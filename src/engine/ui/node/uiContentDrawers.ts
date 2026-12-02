import {Resource} from "../../core";
import type {UiContentBox} from "./uiContentBox";
import type {UiDrawList} from "./uiDrawList";
import type {UiTreeIndex} from "./uiTreeIndex";

export interface UiContentDrawer {
    changedSince(stamp: number): boolean;
    gather(index: UiTreeIndex): void;
    hasContent(node: number): boolean;
    emit(list: UiDrawList, node: number, stateBits: number, content: UiContentBox): void;
}

export class UiContentDrawers extends Resource {
    private _drawers: readonly UiContentDrawer[] = [];
    private _version = 0;

    public get drawers(): readonly UiContentDrawer[] {
        return this._drawers;
    }

    public get version(): number {
        return this._version;
    }

    public add(drawer: UiContentDrawer): void {
        this._drawers = [...this._drawers, drawer];
        this._version++;
    }

    public remove(drawer: UiContentDrawer): void {
        this._drawers = this._drawers.filter(existing => existing !== drawer);
        this._version++;
    }
}
