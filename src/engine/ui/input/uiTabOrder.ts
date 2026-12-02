import type {KeyDownEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {TREE_ORDER_TAB_INDEX} from "./uiFocusable";
import type {UiTreeIndex} from "../node/uiTreeIndex";

export const NO_TAB_STOP = -1;

const NOT_IN_ORDER = -1;
const FIRST_POSITION = 0;
const STEP_FORWARD = 1;
const STEP_BACKWARD = -1;

export function isTabTraversal(event: KeyDownEvent): boolean {
    return event.key === Key.Tab && !event.ctrl && !event.alt && !event.meta;
}

export function tabRank(tabIndex: number): number {
    return tabIndex === TREE_ORDER_TAB_INDEX ? Number.POSITIVE_INFINITY : tabIndex;
}

function enteringPosition(count: number, backwards: boolean): number {
    return backwards ? count - 1 : FIRST_POSITION;
}

function steppedPosition(position: number, count: number, backwards: boolean): number {
    return (position + (backwards ? STEP_BACKWARD : STEP_FORWARD) + count) % count;
}

export class UiTabOrder {
    private readonly _nodes: number[] = [];
    private readonly _tabIndexes: number[] = [];
    private readonly _order: number[] = [];
    private readonly _compare = (a: number, b: number): number =>
        tabRank(this._tabIndexes[a]) - tabRank(this._tabIndexes[b]) || this._nodes[a] - this._nodes[b];

    public clear(): void {
        this._nodes.length = 0;
        this._tabIndexes.length = 0;
    }

    public add(node: number, tabIndex: number): void {
        if (tabIndex < TREE_ORDER_TAB_INDEX) return;
        this._nodes.push(node);
        this._tabIndexes.push(tabIndex);
    }

    public topmostRootWithStops(tree: UiTreeIndex, lowestSlot: number): number {
        const roots = tree.roots;
        for (let slot = roots.length - 1; slot >= lowestSlot; slot--) {
            if (this.anyStopWithin(roots[slot], tree.subtreeEnd[roots[slot]])) return roots[slot];
        }
        return NO_TAB_STOP;
    }

    public next(tree: UiTreeIndex, scope: number, current: number, backwards: boolean): number {
        const order = this._order;
        order.length = 0;
        const scopeEnd = tree.subtreeEnd[scope];
        for (let stop = 0; stop < this._nodes.length; stop++) {
            if (this.stopWithin(stop, scope, scopeEnd)) order.push(stop);
        }
        if (order.length === 0) return NO_TAB_STOP;
        order.sort(this._compare);
        let position = NOT_IN_ORDER;
        for (let i = 0; i < order.length; i++) if (this._nodes[order[i]] === current) position = i;
        const target = position === NOT_IN_ORDER ? enteringPosition(order.length, backwards) : steppedPosition(position, order.length, backwards);
        return this._nodes[order[target]];
    }

    private anyStopWithin(start: number, end: number): boolean {
        for (let stop = 0; stop < this._nodes.length; stop++) {
            if (this.stopWithin(stop, start, end)) return true;
        }
        return false;
    }

    private stopWithin(stop: number, start: number, end: number): boolean {
        return this._nodes[stop] >= start && this._nodes[stop] < end;
    }
}
