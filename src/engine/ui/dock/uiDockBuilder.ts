import {EntityCommandBuffer, NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";
import {ComponentLookup} from "../../core/componentLookup";
import type {WorldSource} from "../../core/worldSource";
import {Parent} from "../../translation/parent";
import {lengthAlong, minimumSizeOf} from "./dockGeometry";
import type {DockSize} from "./dockGeometry";
import {dockStacks} from "./dockLayout";
import type {DockLayout, DockNode, DockSplit, DockStack} from "./dockLayout";
import {UiDockPart} from "./uiDockPart";
import type {UiDockPanelSource} from "./uiDockPanels";
import {dockPageComponents, dockPartName, dockPreviewComponents, dockPreviewName, dockSplitComponents, dockStackComponents, filledUiSize, fillsBothAxes} from "./uiDockParts";
import {NO_MAXIMIZED_STACK} from "./uiDockState";
import type {UiDockState} from "./uiDockState";
import type {UiDockTheme} from "./uiDockTheme";
import {moveUiNode} from "../node/uiNodeParenting";
import {UiSize} from "../node/uiSize";
import {UiSplit} from "./uiSplit";
import {destroyUiSplitHandles} from "./uiSplitHandles";
import {sameNumbers} from "./uiSplitLengths";
import {UiSplitState} from "./uiSplitState";
import {UiTabs} from "./uiTabs";
import {destroyUiTabsParts} from "./uiTabsParts";
import {UiTabsState} from "./uiTabsState";
import {syncUiTabsParts} from "./uiTabsSync";
import {tabsThemeOf} from "./uiTabsTheme";

export const UI_TAB_STRIP_ROWS = 1;

export interface DockBuildContext {
    readonly dock: Entity;
    readonly layout: DockLayout;
    readonly state: UiDockState;
    readonly source: UiDockPanelSource | undefined;
    readonly theme: Readonly<UiDockTheme>;
    readonly thickness: number;
    readonly dragKind: string;
    readonly maximized: string;
}

const READ_ONLY = true;
const ENABLED = true;
const DISABLED = false;

function sameTitles(titles: readonly string[], panels: readonly string[], titleOf: (panel: string) => string): boolean {
    if (titles.length !== panels.length) return false;
    for (let i = 0; i < panels.length; i++) {
        if (titles[i] !== titleOf(panels[i])) return false;
    }
    return true;
}

export class UiDockBuilder {
    private readonly _parents: ComponentLookup<Parent>;
    private readonly _parts: ComponentLookup<UiDockPart>;
    private readonly _sizes: ComponentLookup<UiSize>;
    private readonly _tabs: ComponentLookup<UiTabs>;
    private readonly _tabsStates: ComponentLookup<UiTabsState>;
    private readonly _buffer = new EntityCommandBuffer();
    private readonly _live = new Set<string>();
    private readonly _open = new Set<string>();
    private readonly _created = new Set<Entity>();
    private _context!: DockBuildContext;
    private _staged = false;

    public constructor(private readonly _source: WorldSource) {
        this._parents = new ComponentLookup(_source, Parent);
        this._parts = new ComponentLookup(_source, UiDockPart);
        this._sizes = new ComponentLookup(_source, UiSize);
        this._tabs = new ComponentLookup(_source, UiTabs);
        this._tabsStates = new ComponentLookup(_source, UiTabsState);
    }

    public build(context: DockBuildContext): void {
        this.begin(context);
        this.collect(context.layout.root);
        this._staged = false;
        this.stage(context);
        if (this._staged) return;
        this.apply(context);
        context.state.built = context.layout;
        context.state.builtMaximized = context.maximized;
    }

    public flush(): boolean {
        if (this._buffer.isEmpty) return false;
        this._buffer.playback(this._source.world.entityManager);
        return true;
    }

    public refresh(context: DockBuildContext): void {
        this.begin(context);
        for (const stack of dockStacks(context.layout.root)) {
            const entity = context.state.nodes.get(stack.id);
            if (entity === undefined || !this.exists(entity)) continue;
            this.refreshTitles(entity, stack);
        }
        for (const [panel, page] of context.state.pages) this.placeContent(panel, page);
    }

    private begin(context: DockBuildContext): void {
        this._context = context;
        this._created.clear();
    }

    private collect(root: DockNode | undefined): void {
        this._live.clear();
        this._open.clear();
        const visit = (node: DockNode): void => {
            this._live.add(node.id);
            if (node.kind === "split") node.children.forEach(visit);
            else for (const panel of node.panels) this._open.add(panel);
        };
        if (root !== undefined) visit(root);
    }

    private stage(context: DockBuildContext): void {
        const {dock, layout, state} = context;
        if (layout.root !== undefined) this.stageNode(layout.root, dock);
        for (const [id, entity] of state.nodes) {
            if (this._created.has(entity)) continue;
            if (!this.exists(entity)) state.nodes.delete(id);
            else if (!this._live.has(id)) this.hide(entity);
        }
        for (const [panel, page] of state.pages) {
            if (this._created.has(page)) continue;
            if (!this.exists(page)) state.pages.delete(panel);
            else if (!this._open.has(panel) && !this.isChildOf(page, dock)) this.hide(page);
        }
        if (!this.exists(state.preview)) {
            const entityManager = this._source.world.entityManager;
            state.preview = this._buffer.createEntity(dockPreviewName(entityManager, dock), dockPreviewComponents(dock, context.theme));
            this._buffer.setEnabledState(state.preview, DISABLED);
            this._staged = true;
        }
    }

    private stageNode(node: DockNode, parent: Entity): void {
        const state = this._context.state;
        const existing = state.nodes.get(node.id);
        let entity = existing;
        if (existing === undefined || !this.exists(existing) || this._parts.tryGetComponent(existing, READ_ONLY)?.role !== node.kind) {
            if (existing !== undefined && this.exists(existing)) this.destroyNode(existing);
            entity = this.createNode(node, parent);
            this._created.add(entity);
            state.nodes.set(node.id, entity);
            this._staged = true;
        } else if (!this._source.world.entityManager.isEnabled(existing)) {
            this._buffer.setEnabledState(existing, ENABLED);
            this._staged = true;
        }
        if (node.kind === "split") {
            for (const child of node.children) this.stageNode(child, entity!);
            return;
        }
        for (const panel of node.panels) this.stagePage(panel, entity!);
    }

    private stagePage(panel: string, stack: Entity): void {
        const pages = this._context.state.pages;
        const page = pages.get(panel);
        if (page === undefined || !this.exists(page)) {
            const entityManager = this._source.world.entityManager;
            const created = this._buffer.createEntity(dockPartName(entityManager, this._context.dock, panel), dockPageComponents(this._context.dock, panel, stack));
            this._created.add(created);
            pages.set(panel, created);
            this._staged = true;
            return;
        }
        if (!this.isChildOf(page, stack)) this.hide(page);
    }

    private createNode(node: DockNode, parent: Entity): Entity {
        const {dock} = this._context;
        const name = dockPartName(this._source.world.entityManager, dock, node.id);
        if (node.kind === "split") return this._buffer.createEntity(name, dockSplitComponents(dock, node, parent, this.minimumsOf(node)));
        return this._buffer.createEntity(name, dockStackComponents(dock, node, parent, node.panels.map(panel => this.titleOf(panel)), this._context.dragKind));
    }

    private hide(entity: Entity): void {
        if (!this._source.world.entityManager.isEnabled(entity)) return;
        this._buffer.setEnabledState(entity, DISABLED);
        this._staged = true;
    }

    private apply(context: DockBuildContext): void {
        const {dock, layout, state} = context;
        if (layout.root !== undefined) this.applyNode(layout.root, dock);
        for (const [panel, page] of state.pages) {
            if (!this._open.has(panel)) moveUiNode(this._source.world, this._buffer, page, dock);
            this.placeContent(panel, page);
        }
        for (const [id, entity] of state.nodes) {
            if (this._live.has(id)) continue;
            this.destroyNode(entity);
            state.nodes.delete(id);
        }
        if (layout.root !== undefined && context.maximized !== NO_MAXIMIZED_STACK && context.maximized !== layout.root.id) this.applyMaximized(context, layout.root.id);
    }

    private applyMaximized(context: DockBuildContext, rootId: string): void {
        const {dock, state} = context;
        const maximized = state.nodes.get(context.maximized), root = state.nodes.get(rootId);
        if (maximized === undefined || root === undefined) return;
        moveUiNode(this._source.world, this._buffer, maximized, dock);
        this.fillDock(maximized);
        this.hide(root);
    }

    private applyNode(node: DockNode, parent: Entity): void {
        const world = this._source.world;
        const entity = this._context.state.nodes.get(node.id)!;
        moveUiNode(world, this._buffer, entity, parent);
        if (parent === this._context.dock) this.fillDock(entity);
        if (node.kind === "split") {
            this.applySplit(entity, node);
            for (const child of node.children) this.applyNode(child, entity);
            return;
        }
        this.applyStack(entity, node);
        for (const panel of node.panels) moveUiNode(world, this._buffer, this._context.state.pages.get(panel)!, entity);
    }

    private applySplit(entity: Entity, node: DockSplit): void {
        const split = this._source.world.entityManager.getComponent<UiSplit>(entity, UiSplit)!;
        if (split.axis !== node.axis) split.axis = node.axis;
        if (!sameNumbers(split.sizes, node.sizes)) split.sizes = [...node.sizes];
        const minimums = this.minimumsOf(node);
        if (!sameNumbers(split.minimums, minimums)) split.minimums = minimums;
    }

    private applyStack(entity: Entity, node: DockStack): void {
        const world = this._source.world;
        const tabs = world.entityManager.getComponent<UiTabs>(entity, UiTabs)!;
        const active = node.panels.indexOf(node.active);
        const retitled = this.refreshTitles(entity, node);
        const restyled = tabs.active !== active || !tabs.closable || tabs.dragKind !== this._context.dragKind;
        tabs.active = active;
        tabs.closable = true;
        tabs.dragKind = this._context.dragKind;
        if (retitled || restyled || !this.hasStrip(entity)) syncUiTabsParts(world, entity, tabs, tabsThemeOf(world), this._buffer);
    }

    private refreshTitles(entity: Entity, node: DockStack): boolean {
        const current = this._tabs.tryGetComponent(entity, READ_ONLY);
        if (current === undefined || sameTitles(current.titles, node.panels, panel => this.titleOf(panel))) return false;
        this._source.world.entityManager.getComponent<UiTabs>(entity, UiTabs)!.titles = node.panels.map(panel => this.titleOf(panel));
        return true;
    }

    private fillDock(entity: Entity): void {
        const size = this._sizes.tryGetComponent(entity, READ_ONLY);
        if (size === undefined) this._buffer.addComponent(entity, filledUiSize());
        else if (!fillsBothAxes(size)) Object.assign(this._source.world.entityManager.getComponent<UiSize>(entity, UiSize)!, filledUiSize());
    }

    private placeContent(panel: string, page: Entity): void {
        const content = this._context.source?.contentOf(this._context.dock, panel) ?? NULL_ENTITY;
        if (content === NULL_ENTITY || !this.exists(content) || !this.exists(page) || this.isChildOf(content, page)) return;
        moveUiNode(this._source.world, this._buffer, content, page);
    }

    private hasStrip(entity: Entity): boolean {
        const strip = this._tabsStates.tryGetComponent(entity, READ_ONLY)?.strip ?? NULL_ENTITY;
        return this.exists(strip);
    }

    private destroyNode(entity: Entity): void {
        const entityManager = this._source.world.entityManager;
        const tabsState = this._tabsStates.tryGetComponent(entity, READ_ONLY);
        if (tabsState !== undefined) destroyUiTabsParts(entityManager, this._buffer, tabsState);
        const splitState = entityManager.getComponent<UiSplitState>(entity, UiSplitState);
        if (splitState !== undefined) destroyUiSplitHandles(entityManager, this._buffer, splitState);
        this._buffer.destroyEntity(entity);
    }

    private minimumsOf(node: DockSplit): number[] {
        return node.children.map(child => lengthAlong(minimumSizeOf(child, panel => this.minimumOf(panel), this._context.thickness), node.axis));
    }

    private minimumOf(panel: string): DockSize {
        const {source, dock, theme} = this._context;
        const content = source?.minimumOf?.(dock, panel) ?? {width: theme.minimumWidth, height: theme.minimumHeight};
        return {width: content.width, height: content.height + UI_TAB_STRIP_ROWS};
    }

    private titleOf(panel: string): string {
        return this._context.source?.titleOf(this._context.dock, panel) ?? panel;
    }

    private isChildOf(entity: Entity, parent: Entity): boolean {
        return this._parents.tryGetComponent(entity, READ_ONLY)?.entity === parent;
    }

    private exists(entity: Entity): boolean {
        return entity !== NULL_ENTITY && this._source.world.entityManager.exists(entity);
    }
}
