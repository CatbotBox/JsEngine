import {NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import type {KeyDownEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {resizedLengths, sharesOf} from "./dockGeometry";
import type {UiDirection} from "../layout/flexStyle";
import {UiEvents} from "../input/uiEvents";
import {acceptsUiInput} from "../input/uiInputTarget";
import type {UiKeyHandler} from "../input/uiKeyHandlers";
import {isRowIndex} from "../list/uiRowIndex";
import {UiSplit} from "./uiSplit";
import {childSpansAlong, inFlowChildrenOf} from "./uiSplitChildren";
import {UiSplitHandle} from "./uiSplitHandle";
import {sameNumbers, splitMinimums} from "./uiSplitLengths";
import {NOT_IN_TREE, UiTreeIndex} from "../node/uiTreeIndex";

export const SPLIT_KEY_STEP = 1;
export const SPLIT_KEY_LARGE_STEP = 10;

const CONSUMED = true;
const NOT_CONSUMED = false;
const TOWARD_START = -1;
const TOWARD_END = 1;
const NO_POSITION = 0;

function stepDirection(axis: UiDirection, key: Key): number | undefined {
    const backward = axis === "row" ? Key.Left : Key.Up;
    const forward = axis === "row" ? Key.Right : Key.Down;
    if (key === backward) return TOWARD_START;
    return key === forward ? TOWARD_END : undefined;
}

function keyedDelta(axis: UiDirection, event: KeyDownEvent): number | undefined {
    if (event.key === Key.Home) return -Infinity;
    if (event.key === Key.End) return Infinity;
    const direction = stepDirection(axis, event.key);
    if (direction === undefined) return undefined;
    return direction * (event.shift ? SPLIT_KEY_LARGE_STEP : SPLIT_KEY_STEP);
}

export class UiSplitKeys implements UiKeyHandler {
    private readonly _children: Entity[] = [];

    public constructor(private readonly _world: World) {
    }

    public ownerOf(focused: Entity): Entity {
        const handle = this._world.entityManager.getComponent<UiSplitHandle>(focused, UiSplitHandle);
        return handle === undefined ? NULL_ENTITY : focused;
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        if (event.ctrl || event.alt || event.meta) return NOT_CONSUMED;
        const entityManager = this._world.entityManager;
        const handle = entityManager.getComponent<UiSplitHandle>(focused, UiSplitHandle);
        if (handle === undefined || !acceptsUiInput(entityManager, handle.split)) return NOT_CONSUMED;
        const split = entityManager.getComponent<UiSplit>(handle.split, UiSplit);
        if (split === undefined) return NOT_CONSUMED;
        const delta = keyedDelta(split.axis, event);
        if (delta === undefined) return NOT_CONSUMED;
        this.resize(handle.split, split, handle.gap, delta, focused);
        return CONSUMED;
    }

    private resize(entity: Entity, split: UiSplit, gap: number, delta: number, focused: Entity): void {
        const entityManager = this._world.entityManager;
        const tree = this._world.resources.tryGet(UiTreeIndex);
        const node = tree?.indexOf(entity) ?? NOT_IN_TREE;
        if (node === NOT_IN_TREE) return;
        const children = inFlowChildrenOf(entityManager, tree!, node, this._children);
        if (!isRowIndex(gap + 1, children.length)) return;
        const lengths = childSpansAlong(entityManager, children, split.axis).map(span => span.end - span.start);
        const resized = resizedLengths(lengths, gap, delta, splitMinimums(split.minimums, children.length));
        if (sameNumbers(resized, lengths)) return;
        split.sizes = sharesOf(resized);
        this._world.resources.getOrCreate(UiEvents).emit("change", entity, focused, NO_POSITION, NO_POSITION);
    }
}
