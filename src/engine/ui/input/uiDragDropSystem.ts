import {NULL_ENTITY, System} from "../../core";
import type {Entity} from "../../core";
import {PointerButton} from "../../input/pointerButton";
import {clampScrollOffset, maxScrollOffset} from "../layout/scrollbarGeometry";
import {PLAIN_CLICK} from "../selection/listSelection";
import {dropZoneAt, UI_DROP_ZONES} from "../tree/hierarchyDrop";
import type {UiDropZone} from "../tree/hierarchyDrop";
import {UiContentBox} from "../node/uiContentBox";
import {UiContentDrawers} from "../node/uiContentDrawers";
import {UI_DRAG_PHASES, UiDragDrop} from "./uiDragDrop";
import {cancelUiDrag} from "./uiDragDropCancel";
import {UiDragDropKeys} from "./uiDragDropKeys";
import {UiDraggable} from "./uiDraggable";
import {UiDropIndicatorDrawer} from "./uiDropIndicatorDrawer";
import {UI_DROP_ZONE_MODES, UiDropTarget} from "./uiDropTarget";
import type {UiDropZoneMode} from "./uiDropTarget";
import {UiDropValidators} from "./uiDropValidators";
import {measuredContentOf} from "../node/uiEntityContent";
import {UiEvents} from "./uiEvents";
import type {UiEventOfType} from "./uiEvents";
import {UiInputSystemGroup} from "./uiInputSystemGroup";
import {acceptsUiInput} from "./uiInputTarget";
import {UiInteractable} from "./uiInteractable";
import {UiKeyHandlers} from "./uiKeyHandlers";
import {UiList} from "../list/uiList";
import {listColumnsOf, listLineCount} from "../list/uiListColumns";
import {UiListRow} from "../list/uiListRow";
import {listRowUnder} from "../list/uiListRowUnder";
import {listRowCountOf, listRowHeightOf} from "../list/uiListRows";
import {listViewportHeightOf} from "../list/uiListViewport";
import {clickListRow} from "../list/uiListSelecting";
import {UiListState} from "../list/uiListState";
import {UiRect} from "../node/uiRect";
import {NO_ROW_INDEX} from "../list/uiRowIndex";
import {UiScroll} from "../node/uiScroll";
import {NO_PARENT_INDEX, NOT_IN_TREE, UiTreeIndex} from "../node/uiTreeIndex";
import {UiTextFieldHostSystem} from "../textField/uiTextFieldHostSystem";
import type {SystemCtor} from "../../core/system";
import {HALF} from "../../math/units";

export const UI_DRAG_START_DISTANCE_UNITS = 0.5;
export const DRAG_AUTO_SCROLL_EDGE_ROWS = 1;
export const DRAG_AUTO_SCROLL_INTERVAL_MS = 50;

const DRAGGABLE_COMPONENTS = {read: {interactable: UiInteractable}};
const DRAGGABLE_OPTIONS = {includeEntity: true as const};
const NO_POSITION = 0;
const NO_SCROLL = 0;
const NEVER_SWEPT = -1;
const NO_WAIT_MS = 0;
const SCROLL_UP = -1;
const SCROLL_DOWN = 1;
const NO_SCROLL_DIRECTION = 0;

function beyondDragStart(dx: number, dy: number): boolean {
    return Math.abs(dx) > UI_DRAG_START_DISTANCE_UNITS || Math.abs(dy) > UI_DRAG_START_DISTANCE_UNITS;
}

function zoneWithin(offset: number, height: number, mode: UiDropZoneMode): UiDropZone {
    switch (mode) {
        case "onto":
            return UI_DROP_ZONES.onto;
        case "edges":
            return offset < height * HALF ? UI_DROP_ZONES.before : UI_DROP_ZONES.after;
        case "all":
            return dropZoneAt(offset, height);
    }
}

function appendZone(mode: UiDropZoneMode): UiDropZone {
    return mode === UI_DROP_ZONE_MODES.onto ? UI_DROP_ZONES.onto : UI_DROP_ZONES.after;
}

export class UiDragDropSystem extends System {
    private readonly _draggables = this.createEntityQuery([UiDraggable, UiInteractable]);
    private readonly _content = new UiContentBox();
    private readonly _drawer = new UiDropIndicatorDrawer(this);
    private readonly _declaredDrags = new Set<Entity>();
    private _sweptDraggableCount = NEVER_SWEPT;
    private _keys!: UiDragDropKeys;
    private _overTarget: Entity = NULL_ENTITY;
    private _overIndex = NO_ROW_INDEX;
    private _overZone: UiDropZone = UI_DROP_ZONES.onto;
    private _autoScrollWaitMs = NO_WAIT_MS;

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiTextFieldHostSystem];
    }

    protected onCreate() {
        const resources = this.world.resources;
        resources.getOrCreate(UiEvents);
        resources.getOrCreate(UiDragDrop);
        resources.getOrCreate(UiDropValidators);
        resources.getOrCreate(UiContentDrawers).add(this._drawer);
        this._keys = new UiDragDropKeys(this.world);
        resources.getOrCreate(UiKeyHandlers).add(this._keys);
    }

    protected override onDestroy(): void {
        const resources = this.world.resources;
        resources.tryGet(UiContentDrawers)?.remove(this._drawer);
        resources.tryGet(UiKeyHandlers)?.remove(this._keys);
    }

    onUpdate() {
        this.sweepDeclaredDrags();
        this.declareDrags();
        const session = this.world.resources.getOrCreate(UiDragDrop);
        if (session.phase !== UI_DRAG_PHASES.idle && !acceptsUiInput(this.entityManager, session.source)) cancelUiDrag(this.world, NO_POSITION, NO_POSITION);
        const events = this.world.resources.getOrCreate(UiEvents).events;
        const count = events.length;
        for (let i = 0; i < count; i++) {
            const event = events[i];
            if (event.type === "press") this.press(session, event);
            else if (event.type === "drag") this.drag(session, event);
            else if (event.type === "release") this.release(session, event);
        }
        this.autoScroll(session);
    }

    private autoScroll(session: UiDragDrop): void {
        const direction = session.phase === UI_DRAG_PHASES.dragging ? this.autoScrollDirection(session.target, session.pointerY) : NO_SCROLL_DIRECTION;
        if (direction === NO_SCROLL_DIRECTION) {
            this._autoScrollWaitMs = NO_WAIT_MS;
            return;
        }
        this._autoScrollWaitMs += this.world.time.deltaTimeMs;
        if (this._autoScrollWaitMs < DRAG_AUTO_SCROLL_INTERVAL_MS) return;
        this._autoScrollWaitMs = NO_WAIT_MS;
        const entityManager = this.entityManager;
        const list = entityManager.getComponent<UiList>(session.target, UiList)!;
        const scroll = entityManager.getComponent<UiScroll>(session.target, UiScroll)!;
        const rowHeight = listRowHeightOf(list);
        const maxScroll = maxScrollOffset(this.lineCountOf(session.target, list) * rowHeight, listViewportHeightOf(entityManager, session.target));
        const scrollY = clampScrollOffset(scroll.scrollY + direction * rowHeight, maxScroll);
        if (scrollY !== scroll.scrollY) scroll.scrollY = scrollY;
    }

    private autoScrollDirection(target: Entity, y: number): number {
        const entityManager = this.entityManager;
        if (target === NULL_ENTITY || !entityManager.exists(target)) return NO_SCROLL_DIRECTION;
        const list = entityManager.getComponent<UiList>(target, UiList);
        if (list === undefined || !entityManager.hasComponent(target, UiScroll)) return NO_SCROLL_DIRECTION;
        const top = measuredContentOf(entityManager, target, this._content).top;
        const bottom = top + listViewportHeightOf(entityManager, target);
        const band = DRAG_AUTO_SCROLL_EDGE_ROWS * listRowHeightOf(list);
        if (y >= top && y < top + band) return SCROLL_UP;
        return y < bottom && y >= bottom - band ? SCROLL_DOWN : NO_SCROLL_DIRECTION;
    }

    private declareDrags(): void {
        this._draggables.stream(DRAGGABLE_COMPONENTS, DRAGGABLE_OPTIONS).consume(({entity, interactable}) => {
            if (interactable.drag) return;
            this.entityManager.getComponent<UiInteractable>(entity, UiInteractable)!.drag = true;
            this._declaredDrags.add(entity);
        });
    }

    private sweepDeclaredDrags(): void {
        const count = this._draggables.entityCountIncludingDisabled();
        if (count === this._sweptDraggableCount) return;
        this._sweptDraggableCount = count;
        const entityManager = this.entityManager;
        for (const entity of this._declaredDrags) {
            const exists = entityManager.exists(entity);
            if (exists && entityManager.hasComponent(entity, UiDraggable)) continue;
            this._declaredDrags.delete(entity);
            const interactable = exists ? entityManager.getComponent<UiInteractable>(entity, UiInteractable) : undefined;
            if (interactable?.drag === true) interactable.drag = false;
        }
    }

    private press(session: UiDragDrop, event: UiEventOfType<"press">): void {
        if (event.button !== PointerButton.Left) return;
        if (session.phase !== UI_DRAG_PHASES.idle) cancelUiDrag(this.world, event.x, event.y);
        const entityManager = this.entityManager;
        const source = event.target;
        if (!acceptsUiInput(entityManager, source)) return;
        const draggable = entityManager.getComponent<UiDraggable>(source, UiDraggable);
        if (draggable === undefined) return;
        const fromList = entityManager.hasComponent(source, UiList);
        const index = fromList ? this.rowIndexUnder(source, event.origin) : NO_ROW_INDEX;
        if (fromList && index === NO_ROW_INDEX) return;
        session.phase = UI_DRAG_PHASES.pending;
        session.source = source;
        session.kind = draggable.kind;
        session.data = draggable.data;
        session.sourceIndex = index;
        session.startX = event.x;
        session.startY = event.y;
        session.pointerX = event.x;
        session.pointerY = event.y;
        session.target = NULL_ENTITY;
        session.targetIndex = NO_ROW_INDEX;
        session.zone = UI_DROP_ZONES.onto;
        session.accepted = false;
    }

    private drag(session: UiDragDrop, event: UiEventOfType<"drag">): void {
        if (event.button !== PointerButton.Left || session.phase === UI_DRAG_PHASES.idle || event.target !== session.source) return;
        session.pointerX = event.x;
        session.pointerY = event.y;
        if (session.phase === UI_DRAG_PHASES.pending) {
            if (!beyondDragStart(event.x - session.startX, event.y - session.startY)) return;
            this.start(session, event);
        }
        this.over(session, event);
    }

    private release(session: UiDragDrop, event: UiEventOfType<"release">): void {
        if (event.button !== PointerButton.Left || session.phase === UI_DRAG_PHASES.idle || event.target !== session.source) return;
        if (session.phase === UI_DRAG_PHASES.pending) {
            session.phase = UI_DRAG_PHASES.idle;
            this.resolvePendingPress(session.source, event);
            return;
        }
        const dropped = session.accepted && acceptsUiInput(this.entityManager, session.target);
        if (!dropped) {
            cancelUiDrag(this.world, event.x, event.y);
            return;
        }
        session.phase = UI_DRAG_PHASES.idle;
        const drop = this.world.resources.getOrCreate(UiEvents).emit("drop", session.target, session.source, event.x, event.y);
        drop.index = session.targetIndex;
        drop.zone = session.zone;
    }

    private start(session: UiDragDrop, event: UiEventOfType<"drag">): void {
        session.phase = UI_DRAG_PHASES.dragging;
        const state = this.entityManager.getComponent<UiListState>(session.source, UiListState);
        if (state !== undefined && state.pendingPress !== NO_ROW_INDEX) state.pendingPress = NO_ROW_INDEX;
        this.world.resources.getOrCreate(UiDropValidators).dragStarted(session);
        this.world.resources.getOrCreate(UiEvents).emit("dragStart", session.source, session.source, event.x, event.y).index = session.sourceIndex;
    }

    private over(session: UiDragDrop, event: UiEventOfType<"drag">): void {
        this.locate(session.kind, event.origin, event.y);
        const target = this._overTarget, index = this._overIndex, zone = this._overZone;
        const accepted = target !== NULL_ENTITY && this.world.resources.getOrCreate(UiDropValidators).acceptsDrop(target, index, zone, session);
        const unchanged = target === session.target && index === session.targetIndex && zone === session.zone && accepted === session.accepted;
        if (unchanged) return;
        session.target = target;
        session.targetIndex = index;
        session.zone = zone;
        session.accepted = accepted;
        const over = this.world.resources.getOrCreate(UiEvents).emit("dragOver", target, session.source, event.x, event.y);
        over.index = index;
        over.zone = zone;
    }

    private locate(kind: string, origin: Entity, y: number): void {
        this.place(NULL_ENTITY, NO_ROW_INDEX, UI_DROP_ZONES.onto);
        const tree = this.world.resources.tryGet(UiTreeIndex);
        if (tree === undefined) return;
        const entityManager = this.entityManager;
        for (let node = tree.indexOf(origin); node !== NOT_IN_TREE && node !== NO_PARENT_INDEX; node = tree.parentIndex[node]) {
            const entity = tree.entities[node];
            const target = entityManager.getComponent<UiDropTarget>(entity, UiDropTarget);
            if (target === undefined || !target.accepts.includes(kind) || !acceptsUiInput(entityManager, entity)) continue;
            this.locateWithin(entity, target.zones, origin, y);
            return;
        }
    }

    private locateWithin(target: Entity, zones: UiDropZoneMode, origin: Entity, y: number): void {
        const entityManager = this.entityManager;
        const list = entityManager.getComponent<UiList>(target, UiList);
        if (list === undefined) {
            const rect = entityManager.getComponent<UiRect>(target, UiRect);
            if (rect !== undefined) this.place(target, NO_ROW_INDEX, zoneWithin(y - rect.y, rect.height, zones));
            return;
        }
        const row = listRowUnder(this.world, target, origin);
        if (row === NULL_ENTITY) {
            if (y >= this.rowsBottom(target, list)) this.place(target, NO_ROW_INDEX, appendZone(zones));
            return;
        }
        const rect = entityManager.getComponent<UiRect>(row, UiRect);
        const index = entityManager.getComponent<UiListRow>(row, UiListRow)!.index;
        if (rect !== undefined && index !== NO_ROW_INDEX) this.place(target, index, zoneWithin(y - rect.y, rect.height, zones));
    }

    private rowsBottom(list: Entity, component: Readonly<UiList>): number {
        const content = measuredContentOf(this.entityManager, list, this._content);
        const scrollY = this.entityManager.getComponent<UiScroll>(list, UiScroll)?.scrollY ?? NO_SCROLL;
        return content.top - scrollY + this.lineCountOf(list, component) * listRowHeightOf(component);
    }

    private lineCountOf(list: Entity, component: Readonly<UiList>): number {
        return listLineCount(listRowCountOf(component), listColumnsOf(this.entityManager.getComponent<UiListState>(list, UiListState)));
    }

    private place(target: Entity, index: number, zone: UiDropZone): void {
        this._overTarget = target;
        this._overIndex = index;
        this._overZone = zone;
    }

    private rowIndexUnder(list: Entity, origin: Entity): number {
        const row = listRowUnder(this.world, list, origin);
        return row === NULL_ENTITY ? NO_ROW_INDEX : this.entityManager.getComponent<UiListRow>(row, UiListRow)!.index;
    }

    private resolvePendingPress(source: Entity, event: UiEventOfType<"release">): void {
        const state = this.entityManager.getComponent<UiListState>(source, UiListState);
        if (state === undefined || state.pendingPress === NO_ROW_INDEX) return;
        const index = state.pendingPress;
        state.pendingPress = NO_ROW_INDEX;
        clickListRow(this.world, source, index, PLAIN_CLICK, event.origin, event.x, event.y);
    }
}

export const UI_DRAG_DROP_SYSTEMS: readonly SystemCtor<System>[] = [UiDragDropSystem];
