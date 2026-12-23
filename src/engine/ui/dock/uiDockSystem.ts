import {System, Unchanged} from "../../core";
import type {Entity} from "../../core";
import {PointerButton} from "../../input/pointerButton";
import {dockDropAt} from "./dockGeometry";
import {activatePanel, closePanel, findDockStack, movePanel, resizeSplit} from "./dockLayout";
import type {DockLayout, DockNode, DockStack} from "./dockLayout";
import {UiContentBox} from "../node/uiContentBox";
import {shownDockRoot, UI_DOCK_PANEL_DRAG_KIND, UiDock} from "./uiDock";
import {dockDropAreaOf} from "./uiDockDrop";
import {UI_DOCK_PART_ROLES, UiDockPart} from "./uiDockPart";
import {UiDockPanels} from "./uiDockPanels";
import {endDockDrag, NO_DRAGGED_PANEL, NO_MAXIMIZED_STACK, UiDockState} from "./uiDockState";
import {dockThemeOf} from "./uiDockTheme";
import {UiDragDrop} from "../input/uiDragDrop";
import {UI_DROP_ZONE_MODES, UiDropTarget} from "../input/uiDropTarget";
import {UiEvents} from "../input/uiEvents";
import type {UiEvent} from "../input/uiEvents";
import {UiInputSystemGroup} from "../input/uiInputSystemGroup";
import {UiInteractable} from "../input/uiInteractable";
import {isRowIndex} from "../list/uiRowIndex";
import {UiSplit} from "./uiSplit";
import {UiTabs} from "./uiTabs";
import {UiTabsPart} from "./uiTabsPart";
import {UiDragDropSystem} from "../input/uiDragDropSystem";
import {UiSplitSystem} from "./uiSplitSystem";
import {UiTabsSystem} from "./uiTabsSystem";
import {UiTextFieldHostSystem} from "../textField/uiTextFieldHostSystem";
import {UiDockBuildSystem} from "./uiDockBuildSystem";
import {UiDockOrderSystem} from "./uiDockOrderSystem";
import type {SystemCtor} from "../../core/system";

const DOCK_TARGET_COMPONENTS = {write: {target: UiDropTarget, interactable: UiInteractable}};
const SOLE_PANEL = 1;

interface DockTab {
    readonly dock: Entity;
    readonly stack: DockStack;
    readonly panel: string;
}

export class UiDockSystem extends System {
    private readonly _docks = this.createEntityQuery([UiDock, UiDockState]);
    private readonly _dockTargets = this.createEntityQuery([UiDock, UiDropTarget, UiInteractable]);
    private readonly _changedDocks = {filterLastUpdated: 0, structuralFilter: "additions" as const};
    private readonly _content = new UiContentBox();

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiTextFieldHostSystem, UiSplitSystem, UiTabsSystem, UiDragDropSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._docks);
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
            case "doubleClick":
                if (event.button === PointerButton.Left) this.toggleMaximized(event.target, event.origin, event.x, event.y);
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

    private toggleMaximized(title: Entity, origin: Entity, x: number, y: number): void {
        const tab = this.tabAt(title);
        if (tab === undefined) return;
        const dock = this.entityManager.getComponent<UiDock>(tab.dock, UiDock)!;
        dock.maximized = dock.maximized === tab.stack.id ? NO_MAXIMIZED_STACK : tab.stack.id;
        this.world.resources.getOrCreate(UiEvents).emit("change", tab.dock, origin, x, y);
    }

    private tabAt(title: Entity): DockTab | undefined {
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
        const dragged = this.tabAt(title);
        if (dragged === undefined) return;
        const state = this.stateOf(dragged.dock);
        state.dragged = dragged.panel;
        state.excludedStack = dragged.stack.panels.length === SOLE_PANEL ? dragged.stack.id : undefined;
        state.drop = undefined;
        this.dragOver(title, x, y);
    }

    private dragOver(title: Entity, x: number, y: number): void {
        const dragged = this.tabAt(title);
        if (dragged === undefined) return;
        const state = this.stateOf(dragged.dock);
        if (state.dragged !== dragged.panel || state.built === undefined) return;
        const area = dockDropAreaOf(this.entityManager, dragged.dock, this.shownRootOf(dragged.dock, state.built), state.nodes, this._content);
        state.drop = dockDropAt(x, y, area, dockThemeOf(this.world).rootEdgeBand, state.excludedStack);
    }

    private drop(target: Entity, origin: Entity, x: number, y: number): void {
        const entityManager = this.entityManager;
        if (!entityManager.exists(target) || !entityManager.hasComponent(target, UiDock)) return;
        const state = this.stateOf(target);
        const panel = state.dragged;
        const built = state.built;
        endDockDrag(state);
        if (panel === NO_DRAGGED_PANEL || built === undefined) return;
        const drop = dockDropAt(x, y, dockDropAreaOf(entityManager, target, this.shownRootOf(target, built), state.nodes, this._content), dockThemeOf(this.world).rootEdgeBand, state.excludedStack);
        if (drop !== undefined) this.setLayout(target, movePanel(this.layoutOf(target), panel, drop.target), origin, x, y);
    }

    private endDragOf(title: Entity): void {
        const dragged = this.tabAt(title);
        if (dragged !== undefined) endDockDrag(this.stateOf(dragged.dock));
    }

    private shownRootOf(dock: Entity, built: DockLayout): DockNode | undefined {
        return shownDockRoot(built, this.stateOf(dock).builtMaximized);
    }
}

export const UI_DOCK_SYSTEMS: readonly SystemCtor<System>[] = [UiDockSystem, UiDockBuildSystem, UiDockOrderSystem];
