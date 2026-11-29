import {System, Unchanged} from "../core";
import type {Entity} from "../core";
import {PointerButton} from "../input/pointerButton";
import {resizedLengths, sharesOf} from "./dock/dockGeometry";
import {UiContentDrawers} from "./uiContentDrawers";
import {UiEvents} from "./uiEvents";
import type {UiDragEvent, UiPressEvent, UiReleaseEvent} from "./uiEvents";
import {UiInputSystemGroup} from "./uiInputSystemGroup";
import {acceptsUiInput} from "./uiInputTarget";
import {UiInteractable} from "./uiInteractable";
import {NO_ROW_INDEX} from "./uiRowIndex";
import {UiSplit} from "./uiSplit";
import {childSpansAlong, inFlowChildrenOf} from "./uiSplitChildren";
import {sameNumbers, splitMinimums, splitterIndexAt} from "./uiSplitLengths";
import {NO_SPLIT_LENGTHS, UiSplitState} from "./uiSplitState";
import {UiSplitterDrawer} from "./uiSplitterDrawer";
import {UI_SPLIT_PRIORITY} from "./uiSystemPriorities";
import {NOT_IN_TREE, UiTreeIndex} from "./uiTreeIndex";

const SPLIT_INTERACTABLES = {write: {interactable: UiInteractable}};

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
    private readonly _children: Entity[] = [];
    private readonly _drawer = new UiSplitterDrawer(this);

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override priority(): number {
        return UI_SPLIT_PRIORITY;
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._splits);
        this.world.resources.getOrCreate(UiEvents);
        this.world.resources.getOrCreate(UiContentDrawers).add(this._drawer);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiContentDrawers)?.remove(this._drawer);
    }

    onUpdate() {
        this.declareSplitters();
        const events = this.world.resources.getOrCreate(UiEvents);
        const all = events.events;
        const count = all.length;
        for (let i = 0; i < count; i++) {
            const event = all[i];
            if (event.type === "press" && event.button === PointerButton.Left) this.press(event);
            else if (event.type === "drag" && event.button === PointerButton.Left) this.drag(events, event);
            else if (event.type === "release" && event.button === PointerButton.Left) this.release(event);
        }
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
    }

    private drag(events: UiEvents, event: UiDragEvent): void {
        const entityManager = this.entityManager;
        const target = event.target;
        const state = entityManager.getComponent<UiSplitState>(target, UiSplitState);
        if (state === undefined || state.dragged === NO_ROW_INDEX) return;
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
