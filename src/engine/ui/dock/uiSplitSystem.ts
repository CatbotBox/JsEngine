import {commandBufferOf, ENTITIES_INCLUDING_DISABLED, NULL_ENTITY, System, Unchanged} from "../../core";
import type {Entity} from "../../core";
import {PointerButton} from "../../input/pointerButton";
import {resizedLengths, sharesOf} from "./dockGeometry";
import {UiContentDrawers} from "../node/uiContentDrawers";
import {UiEvents} from "../input/uiEvents";
import type {UiDragEvent, UiPressEvent, UiReleaseEvent} from "../input/uiEvents";
import {POINTER_FOCUS, UiFocus} from "../input/uiFocus";
import {UiPointerShapeHooks} from "../node/uiHost";
import type {UiPointerShapeHook} from "../node/uiHost";
import {UiInputSystemGroup} from "../input/uiInputSystemGroup";
import {acceptsUiInput} from "../input/uiInputTarget";
import {UiInteractable} from "../input/uiInteractable";
import {UiKeyHandlers} from "../input/uiKeyHandlers";
import type {UiPointerShape} from "../input/uiPointerShape";
import {isRowIndex, NO_ROW_INDEX} from "../list/uiRowIndex";
import {UiSplit} from "./uiSplit";
import {childSpansAlong, inFlowChildrenOf} from "./uiSplitChildren";
import {UiSplitHandle} from "./uiSplitHandle";
import {orderSplitHandles} from "./uiSplitHandles";
import {UiSplitKeys} from "./uiSplitKeys";
import {sameNumbers, splitMinimums, splitterIndexAt} from "./uiSplitLengths";
import {NO_SPLIT_LENGTHS, UiSplitState} from "./uiSplitState";
import {UiSplitterDrawer} from "./uiSplitterDrawer";
import {NOT_IN_TREE, UiTreeIndex} from "../node/uiTreeIndex";
import {UiTextFieldHostSystem} from "../textField/uiTextFieldHostSystem";
import {UiSplitHandleSyncSystem} from "./uiSplitHandleSyncSystem";
import {UiSplitLayoutSystem} from "./uiSplitLayoutSystem";
import type {SystemCtor} from "../../core/system";

const SPLIT_INTERACTABLES = {write: {interactable: UiInteractable}};
const SPLIT_STATES = {write: {state: UiSplitState}};
const HANDLE_OWNERS = {read: {state: UiSplitState}};
const HANDLE_COMPONENTS = {read: {handle: UiSplitHandle}};
const EVERY_SPLIT = {includeEntity: true as const};
const ROW_GAP_SHAPE: UiPointerShape = "columnResize";
const COLUMN_GAP_SHAPE: UiPointerShape = "rowResize";

function positionAlong(split: Readonly<UiSplit>, x: number, y: number): number {
    return split.axis === "row" ? x : y;
}

function endDrag(state: UiSplitState): void {
    state.dragged = NO_ROW_INDEX;
    state.dragLengths = NO_SPLIT_LENGTHS;
    state.dragMinimums = NO_SPLIT_LENGTHS;
}

export class UiSplitSystem extends System {
    private readonly _splits = this.createEntityQuery([UiSplit, UiInteractable]);
    private readonly _changedSplits = {filterLastUpdated: 0, structuralFilter: "additions" as const};
    private readonly _splitStates = this.createEntityQuery([UiSplitState]);
    private readonly _handles = this.createEntityQuery([UiSplitHandle]);
    private readonly _children: Entity[] = [];
    private readonly _drawer = new UiSplitterDrawer(this);
    private readonly _shapes: UiPointerShapeHook = {shapeAt: (origin, x, y) => this.gapShapeAt(origin, x, y)};
    private _keys!: UiSplitKeys;

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiTextFieldHostSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._splits);
        this.requireAnyForUpdate(this._handles);
        const resources = this.world.resources;
        resources.getOrCreate(UiEvents);
        resources.getOrCreate(UiContentDrawers).add(this._drawer);
        resources.getOrCreate(UiPointerShapeHooks).splitters = this._shapes;
        this._keys = new UiSplitKeys(this.world);
        resources.getOrCreate(UiKeyHandlers).add(this._keys);
    }

    protected override onDestroy(): void {
        const resources = this.world.resources;
        resources.tryGet(UiContentDrawers)?.remove(this._drawer);
        const hooks = resources.tryGet(UiPointerShapeHooks);
        if (hooks?.splitters === this._shapes) hooks.splitters = undefined;
        resources.tryGet(UiKeyHandlers)?.remove(this._keys);
    }

    onUpdate() {
        this.declareSplitters();
        this.sweepOrphanHandles();
        this.orderHandles();
        const events = this.world.resources.getOrCreate(UiEvents);
        const all = events.events;
        const count = all.length;
        for (let i = 0; i < count; i++) {
            const event = all[i];
            if (event.type === "press" && event.button === PointerButton.Left) this.press(event);
            else if (event.type === "drag" && event.button === PointerButton.Left) this.drag(events, event);
            else if (event.type === "release" && event.button === PointerButton.Left) this.release(event);
        }
        this.markFocusedGaps();
    }

    private orderHandles(): void {
        const entityManager = this.entityManager;
        this._splitStates.stream(HANDLE_OWNERS, EVERY_SPLIT).consume(({entity, state}) => {
            if (state.handles.length > 0) orderSplitHandles(entityManager, entity, state.handles);
        });
    }

    private gapShapeAt(origin: Entity, x: number, y: number): UiPointerShape | undefined {
        const split = this.splitGapAt(origin, x, y);
        if (split === undefined) return undefined;
        return split.axis === "row" ? ROW_GAP_SHAPE : COLUMN_GAP_SHAPE;
    }

    private splitGapAt(origin: Entity, x: number, y: number): Readonly<UiSplit> | undefined {
        const entityManager = this.entityManager;
        if (origin === NULL_ENTITY || !entityManager.exists(origin)) return undefined;
        const split = entityManager.getComponent<UiSplit>(origin, UiSplit);
        const tree = this.world.resources.tryGet(UiTreeIndex);
        const node = tree?.indexOf(origin) ?? NOT_IN_TREE;
        if (split === undefined || node === NOT_IN_TREE || !acceptsUiInput(entityManager, origin)) return undefined;
        const spans = childSpansAlong(entityManager, inFlowChildrenOf(entityManager, tree!, node, this._children), split.axis);
        return splitterIndexAt(positionAlong(split, x, y), spans) === NO_ROW_INDEX ? undefined : split;
    }

    private sweepOrphanHandles(): void {
        const entityManager = this.entityManager;
        let orphans: Entity[] | undefined;
        this._handles.stream(HANDLE_COMPONENTS, ENTITIES_INCLUDING_DISABLED).consume(({entity, handle}) => {
            const owner = entityManager.exists(handle.split) ? entityManager.getComponent<UiSplitState>(handle.split, UiSplitState) : undefined;
            if (owner === undefined || !owner.handles.includes(entity)) (orphans ??= []).push(entity);
        });
        if (orphans === undefined) return;
        const buffer = commandBufferOf(this.world);
        for (const orphan of orphans) buffer.destroyEntity(orphan);
    }

    private markFocusedGaps(): void {
        const entityManager = this.entityManager;
        const focus = this.world.resources.tryGet(UiFocus);
        const focused = focus === undefined || !focus.focusVisible ? NULL_ENTITY : focus.focused;
        const handle = focused !== NULL_ENTITY && entityManager.exists(focused) ? entityManager.getComponent<UiSplitHandle>(focused, UiSplitHandle) : undefined;
        this._splitStates.stream(SPLIT_STATES, EVERY_SPLIT).consume(({entity, state}) => {
            const gap = handle !== undefined && handle.split === entity ? handle.gap : NO_ROW_INDEX;
            if (state.focusedGap === gap) return Unchanged;
            state.focusedGap = gap;
            return undefined;
        });
    }

    private declareSplitters(): void {
        this._changedSplits.filterLastUpdated = this.lastUpdateStamp;
        this._splits.stream(SPLIT_INTERACTABLES, this._changedSplits).consume(({interactable}) => {
            if (!interactable.click && interactable.drag) return Unchanged;
            interactable.click = false;
            interactable.drag = true;
            return undefined;
        });
    }

    private press(event: UiPressEvent): void {
        const entityManager = this.entityManager;
        const target = event.target;
        const state = entityManager.getComponent<UiSplitState>(target, UiSplitState);
        if (state === undefined) return;
        if (state.dragged !== NO_ROW_INDEX) endDrag(state);
        const split = entityManager.getComponent<UiSplit>(target, UiSplit);
        const tree = this.world.resources.tryGet(UiTreeIndex);
        const node = tree?.indexOf(target) ?? NOT_IN_TREE;
        if (event.origin !== target || split === undefined || node === NOT_IN_TREE || !acceptsUiInput(entityManager, target)) return;
        const children = inFlowChildrenOf(entityManager, tree!, node, this._children);
        const spans = childSpansAlong(entityManager, children, split.axis);
        const position = positionAlong(split, event.x, event.y);
        const boundary = splitterIndexAt(position, spans);
        if (boundary === NO_ROW_INDEX) return;
        state.dragged = boundary;
        state.dragStart = position;
        state.dragLengths = spans.map(span => span.end - span.start);
        state.dragMinimums = splitMinimums(split.minimums, children.length);
        if (isRowIndex(boundary, state.handles.length) && entityManager.exists(state.handles[boundary])) {
            this.world.resources.getOrCreate(UiFocus).focus(state.handles[boundary], POINTER_FOCUS);
        }
    }

    private drag(events: UiEvents, event: UiDragEvent): void {
        const entityManager = this.entityManager;
        const target = event.target;
        const state = entityManager.getComponent<UiSplitState>(target, UiSplitState);
        if (state === undefined || state.dragged === NO_ROW_INDEX) return;
        if (!acceptsUiInput(entityManager, target)) {
            endDrag(state);
            return;
        }
        const split = entityManager.getComponent<UiSplit>(target, UiSplit)!;
        const lengths = resizedLengths(state.dragLengths, state.dragged, positionAlong(split, event.x, event.y) - state.dragStart, state.dragMinimums);
        const shares = sharesOf(lengths);
        if (sameNumbers(shares, split.sizes)) return;
        split.sizes = shares;
        events.emit("change", target, event.origin, event.x, event.y);
    }

    private release(event: UiReleaseEvent): void {
        const state = this.entityManager.getComponent<UiSplitState>(event.target, UiSplitState);
        if (state !== undefined && state.dragged !== NO_ROW_INDEX) endDrag(state);
    }
}

export const UI_SPLIT_SYSTEMS: readonly SystemCtor<System>[] = [UiSplitHandleSyncSystem, UiSplitSystem, UiSplitLayoutSystem];
