import type {Entity} from "../../core";
import {NO_PREVIOUS_NODE} from "../layout/flexAxis";
import type {UiTreeIndex} from "./uiTreeIndex";

export class UiTreeRemap {
    private readonly _previousNodeOfEntity = new Map<Entity, number>();
    private _previousSubtreeEnd = new Int32Array(0);
    private _previousNodeOf = new Int32Array(0);

    public remember(index: UiTreeIndex): void {
        const nodeOfEntity = this._previousNodeOfEntity, entities = index.entities;
        nodeOfEntity.clear();
        for (let node = 0; node < index.count; node++) nodeOfEntity.set(entities[node], node);
        this._previousSubtreeEnd = index.subtreeEnd.slice(0, index.count);
    }

    public match(index: UiTreeIndex): Int32Array {
        if (this._previousNodeOf.length < index.count) this._previousNodeOf = new Int32Array(index.subtreeEnd.length);
        const previousNodeOf = this._previousNodeOf, nodeOfEntity = this._previousNodeOfEntity, entities = index.entities;
        for (let node = 0; node < index.count; node++) previousNodeOf[node] = nodeOfEntity.get(entities[node]) ?? NO_PREVIOUS_NODE;
        return previousNodeOf;
    }

    public childrenChanged(index: UiTreeIndex, node: number): boolean {
        const previousNodeOf = this._previousNodeOf, previous = previousNodeOf[node];
        if (previous === NO_PREVIOUS_NODE) return true;
        const subtreeEnd = index.subtreeEnd, previousSubtreeEnd = this._previousSubtreeEnd, previousEnd = previousSubtreeEnd[previous];
        let previousChild = previous + 1;
        for (let child = node + 1; child < subtreeEnd[node]; child = subtreeEnd[child]) {
            if (previousChild >= previousEnd || previousNodeOf[child] !== previousChild) return true;
            previousChild = previousSubtreeEnd[previousChild];
        }
        return previousChild !== previousEnd;
    }
}
