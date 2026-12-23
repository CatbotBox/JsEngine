import {NULL_ENTITY, Resource} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {UNIT_ASPECT} from "../look/readerMetrics";

export type TouchTurn = "undecided" | "scrolls" | "sideways";

export interface TouchedPlace {
    readonly scroller: Entity;
    readonly holdsSideways: boolean;
}

const DRAG_START_ROWS = 0.4;
const SPEED_KEPT_PER_SECOND = 0.05;
const LEAST_SPEED_ROWS_PER_SECOND = 1;
const NEWEST_SPEED_PART = 0.6;

export const NOWHERE: TouchedPlace = {scroller: NULL_ENTITY, holdsSideways: false};

export class TouchScroll extends Resource {
    public isTouching = false;
    public wasPressedByTouch = false;
    private _place = NOWHERE;
    private _turn: TouchTurn = "undecided";
    private _pressedX = 0;
    private _pressedY = 0;
    private _lastY = 0;
    private _movedRows = 0;
    private _speed = 0;

    public get scroller(): Entity {
        return this._place.scroller;
    }

    public get isDragging(): boolean {
        return this._turn === "scrolls";
    }

    public get isSideways(): boolean {
        return this._turn === "sideways";
    }

    public press(place: TouchedPlace, x: number, y: number): void {
        this._place = place;
        this._turn = "undecided";
        this._pressedX = x;
        this._pressedY = y;
        this._lastY = y;
        this._movedRows = 0;
        this._speed = 0;
        this.isTouching = true;
    }

    public move(x: number, y: number): void {
        if (this._turn === "undecided") this._turn = this.turnAt(Math.abs(x - this._pressedX) * UNIT_ASPECT, Math.abs(y - this._pressedY));
        if (this._turn !== "scrolls") return;
        this._movedRows += this._lastY - y;
        this._lastY = y;
    }

    public forgetTurn(): void {
        this._turn = "undecided";
    }

    public takeMovedRows(deltaTimeMs: number): number {
        const moved = this._movedRows;
        this._movedRows = 0;
        if (this.isDragging && deltaTimeMs > 0) this._speed = this._speed * (1 - NEWEST_SPEED_PART) + moved / deltaTimeMs * MS_PER_SECOND * NEWEST_SPEED_PART;
        return moved;
    }

    public coast(deltaTimeMs: number): number {
        const seconds = deltaTimeMs / MS_PER_SECOND;
        this._speed *= SPEED_KEPT_PER_SECOND ** seconds;
        if (Math.abs(this._speed) < LEAST_SPEED_ROWS_PER_SECOND) this._speed = 0;
        return this._speed * seconds;
    }

    public get isCoasting(): boolean {
        return this._speed !== 0;
    }

    public stop(): void {
        this._speed = 0;
    }

    private turnAt(acrossRows: number, downRows: number): TouchTurn {
        if (Math.max(acrossRows, downRows) < DRAG_START_ROWS) return "undecided";
        return this._place.holdsSideways && acrossRows > downRows ? "sideways" : "scrolls";
    }
}
