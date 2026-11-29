import {EntityCommandBufferSystem, NULL_ENTITY, System, Unchanged} from "../core";
import type {Entity} from "../core";
import {PointerButton} from "../input/pointerButton";
import {dockDropAt} from "./dock/dockGeometry";
import {activatePanel, closePanel, findDockStack, movePanel, resizeSplit} from "./dock/dockLayout";
import type {DockLayout, DockStack} from "./dock/dockLayout";
import {UiBox} from "./uiBox";
import {UiContentBox} from "./uiContentBox";
import {UI_DOCK_PANEL_DRAG_KIND, UiDock} from "./uiDock";
import {UiDockBuilder} from "./uiDockBuilder";
import type {DockBuildContext} from "./uiDockBuilder";
import {dockContentRect, dockDropAreaOf} from "./uiDockDrop";
import {UI_DOCK_PART_ROLES, UiDockPart} from "./uiDockPart";
import {UiDockPanels} from "./uiDockPanels";
import {styleDockPreview} from "./uiDockParts";
import {NO_DRAGGED_PANEL, UiDockState} from "./uiDockState";
import {dockThemeOf} from "./uiDockTheme";
import {dragSessionOf, UI_DRAG_PHASES, UiDragDrop} from "./uiDragDrop";
import {UI_DROP_ZONE_MODES, UiDropTarget} from "./uiDropTarget";
import {UiEvents} from "./uiEvents";
import type {UiEvent} from "./uiEvents";
import {UiInputSystemGroup} from "./uiInputSystemGroup";
import {UiInteractable} from "./uiInteractable";
import {UiOffset} from "./uiOffset";
import {isRowIndex} from "./uiRowIndex";
import {UiSize} from "./uiSize";
import {UiSplit} from "./uiSplit";
import {splitThemeOf} from "./uiSplitTheme";
import {UI_DOCK_PRIORITY} from "./uiSystemPriorities";
import {UiTabs} from "./uiTabs";
import {UiTabsPart} from "./uiTabsPart";

const DOCK_TARGET_COMPONENTS = {write: {target: UiDropTarget, interactable: UiInteractable}};
const DOCK_COMPONENTS = {read: {dock: UiDock}, write: {state: UiDockState}};
const EVERY_DOCK = {includeEntity: true as const};
const ENABLED = true;
const DISABLED = false;
const SOLE_PANEL = 1;

interface DraggedTab {
    readonly dock: Entity;
    readonly stack: DockStack;
    readonly panel: string;
}

export class UiDockSystem extends System {
    private readonly _docks = this.createEntityQuery([UiDock, UiDockState]);
    private readonly _dockTargets = this.createEntityQuery([UiDock, UiDropTarget, UiInteractable]);
    private readonly _changedDocks = {filterLastUpdated: 0, structuralFilter: "additions" as const};
    private readonly _builder = new UiDockBuilder(this);
    private readonly _content = new UiContentBox();

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override priority(): number {
        return UI_DOCK_PRIORITY;
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._docks);
        this.world.ensureSystemExists(EntityCommandBufferSystem);
        const resources = this.world.resources;
        resources.getOrCreate(UiEvents);
        resources.getOrCreate(UiDragDrop);
        resources.getOrCreate(UiDockPanels);
    }

    onUpdate() {
        this.declareDropTargets();
        const events = this.world.resources.getOrCreate(UiEvents).events;
        const count = events.length;
        for (let i = 0; i < count; i++) this.handle(events[i]);
        this._docks.stream(DOCK_COMPONENTS, EVERY_DOCK).consume(({entity, dock, state}) => {
            this.syncDock(entity, dock.layout, state);
            return Unchanged;
        });
    }

    private declareDropTargets(): void {
        this._changedDocks.filterLastUpdated = this.lastUpdateStamp;
        this._dockTargets.stream(DOCK_TARGET_COMPONENTS, this._changedDocks).consume(({target, interactable}) => {
            const declared = target.accepts.length === 1 && target.accepts[0] === UI_DOCK_PANEL_DRAG_KIND && target.zones === UI_DROP_ZONE_MODES.onto && !target.indicator && !interactable.click;
            if (declared) return Unchanged;
            target.accepts = [UI_DOCK_PANEL_DRAG_KIND];
            target.zones = UI_DROP_ZONE_MODES.onto;
            target.indicator = false;
            interactable.click = false;
            return undefined;
        });
    }

    private handle(event: UiEvent): void {
        switch (event.type) {
            case "change":
                this.changed(event.target, event.origin, event.x, event.y);
                return;
            case "close":
                this.closeTab(event.target, event.index, event.origin, event.x, event.y);
                return;
            case "dragStart":
                this.startDrag(event.target, event.x, event.y);
                return;
            case "drag":
                if (event.button === PointerButton.Left) this.dragOver(event.target, event.x, event.y);
                return;
            case "drop":
                this.drop(event.target, event.origin, event.x, event.y);
                return;
            case "dragCancel":
                this.endDragOf(event.target);
                return;
        }
    }

    private partOf(entity: Entity): Readonly<UiDockPart> | undefined {
        const entityManager = this.entityManager;
        if (!entityManager.exists(entity)) return undefined;
        const part = entityManager.getComponent<UiDockPart>(entity, UiDockPart);
        return part !== undefined && entityManager.exists(part.dock) && entityManager.hasComponent(part.dock, UiDock) ? part : undefined;
    }

    private layoutOf(dock: Entity): DockLayout {
        return this.entityManager.getComponent<UiDock>(dock, UiDock)!.layout;
    }

    private stateOf(dock: Entity): UiDockState {
        return this.entityManager.getComponent<UiDockState>(dock, UiDockState)!;
    }

    private setLayout(dock: Entity, layout: DockLayout, origin: Entity, x: number, y: number): void {
        const component = this.entityManager.getComponent<UiDock>(dock, UiDock)!;
        if (component.layout === layout) return;
        component.layout = layout;
        this.world.resources.getOrCreate(UiEvents).emit("change", dock, origin, x, y);
    }

    private changed(target: Entity, origin: Entity, x: number, y: number): void {
        const part = this.partOf(target);
        if (part === undefined) return;
        const layout = this.layoutOf(part.dock);
        if (part.role === UI_DOCK_PART_ROLES.split) {
            this.setLayout(part.dock, resizeSplit(layout, part.id, this.entityManager.getComponent<UiSplit>(target, UiSplit)!.sizes), origin, x, y);
            return;
        }
        if (part.role !== UI_DOCK_PART_ROLES.stack) return;
        const stack = findDockStack(layout, part.id);
        const active = this.entityManager.getComponent<UiTabs>(target, UiTabs)!.active;
        if (stack !== undefined && isRowIndex(active, stack.panels.length)) this.setLayout(part.dock, activatePanel(layout, stack.panels[active]), origin, x, y);
    }

    private closeTab(target: Entity, index: number, origin: Entity, x: number, y: number): void {
        const part = this.partOf(target);
        if (part === undefined || part.role !== UI_DOCK_PART_ROLES.stack) return;
        const layout = this.layoutOf(part.dock);
        const stack = findDockStack(layout, part.id);
        if (stack !== undefined && isRowIndex(index, stack.panels.length)) this.setLayout(part.dock, closePanel(layout, stack.panels[index]), origin, x, y);
    }

    private draggedTabAt(title: Entity): DraggedTab | undefined {
        const entityManager = this.entityManager;
        if (!entityManager.exists(title)) return undefined;
        const tabsPart = entityManager.getComponent<UiTabsPart>(title, UiTabsPart);
        const part = tabsPart === undefined ? undefined : this.partOf(tabsPart.tabs);
        if (tabsPart === undefined || part === undefined || part.role !== UI_DOCK_PART_ROLES.stack) return undefined;
        const stack = findDockStack(this.layoutOf(part.dock), part.id);
        if (stack === undefined || !isRowIndex(tabsPart.index, stack.panels.length)) return undefined;
        return {dock: part.dock, stack, panel: stack.panels[tabsPart.index]};
    }

    private startDrag(title: Entity, x: number, y: number): void {
        const dragged = this.draggedTabAt(title);
        if (dragged === undefined) return;
        const state = this.stateOf(dragged.dock);
        state.dragged = dragged.panel;
        state.excludedStack = dragged.stack.panels.length === SOLE_PANEL ? dragged.stack.id : undefined;
        state.drop = undefined;
        this.dragOver(title, x, y);
    }

    private dragOver(title: Entity, x: number, y: number): void {
        const dragged = this.draggedTabAt(title);
        if (dragged === undefined) return;
        const state = this.stateOf(dragged.dock);
        if (state.dragged !== dragged.panel || state.built === undefined) return;
        const area = dockDropAreaOf(this.entityManager, dragged.dock, state.built, state.nodes, this._content);
        state.drop = dockDropAt(x, y, area, dockThemeOf(this.world).rootEdgeBand, state.excludedStack);
    }

    private drop(target: Entity, origin: Entity, x: number, y: number): void {
        const entityManager = this.entityManager;
        if (!entityManager.exists(target) || !entityManager.hasComponent(target, UiDock)) return;
        const state = this.stateOf(target);
        const panel = state.dragged;
        const built = state.built;
        this.endDrag(state);
        if (panel === NO_DRAGGED_PANEL || built === undefined) return;
        const drop = dockDropAt(x, y, dockDropAreaOf(entityManager, target, built, state.nodes, this._content), dockThemeOf(this.world).rootEdgeBand, state.excludedStack);
        if (drop !== undefined) this.setLayout(target, movePanel(this.layoutOf(target), panel, drop.target), origin, x, y);
    }

    private endDragOf(title: Entity): void {
        const dragged = this.draggedTabAt(title);
        if (dragged !== undefined) this.endDrag(this.stateOf(dragged.dock));
    }

    private endDrag(state: UiDockState): void {
        state.dragged = NO_DRAGGED_PANEL;
        state.excludedStack = undefined;
        state.drop = undefined;
    }

    private syncDock(dock: Entity, layout: DockLayout, state: UiDockState): void {
        const context: DockBuildContext = {
            dock,
            layout,
            state,
            source: this.world.resources.getOrCreate(UiDockPanels).sourceFor(dock),
            theme: dockThemeOf(this.world),
            thickness: splitThemeOf(this.world).thickness,
            dragKind: UI_DOCK_PANEL_DRAG_KIND,
        };
        if (layout !== state.built) this._builder.build(context);
        if (state.built !== undefined) this._builder.refresh({...context, layout: state.built});
        if (state.dragged !== NO_DRAGGED_PANEL && dragSessionOf(this.world).phase !== UI_DRAG_PHASES.dragging) this.endDrag(state);
        this.placePreview(dock, state);
    }

    private placePreview(dock: Entity, state: Readonly<UiDockState>): void {
        const entityManager = this.entityManager;
        const preview = state.preview;
        if (preview === NULL_ENTITY || !entityManager.exists(preview)) return;
        const shown = entityManager.isEnabled(preview);
        const buffer = this.world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
        const drop = state.drop;
        if (drop === undefined) {
            if (shown) buffer.setEnabledState(preview, DISABLED);
            return;
        }
        const content = dockContentRect(entityManager, dock, this._content);
        const offset = entityManager.getComponent<UiOffset>(preview, UiOffset)!;
        const size = entityManager.getComponent<UiSize>(preview, UiSize)!;
        offset.x = Math.round(drop.preview.left - content.left);
        offset.y = Math.round(drop.preview.top - content.top);
        size.width = Math.round(drop.preview.width);
        size.height = Math.round(drop.preview.height);
        styleDockPreview(dockThemeOf(this.world), entityManager.getComponent<UiBox>(preview, UiBox)!);
        if (!shown) buffer.setEnabledState(preview, ENABLED);
    }
}
