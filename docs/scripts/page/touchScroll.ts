import {NULL_ENTITY, Resource} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {MS_PER_SECOND} from "@jsengine/engine/math";

const DRAG_START_ROWS = 0.4;
const SPEED_KEPT_PER_SECOND = 0.05;
const LEAST_SPEED_ROWS_PER_SECOND = 1;
const NEWEST_SPEED_PART = 0.6;

export class TouchScroll extends Resource {
    public scroller: Entity = NULL_ENTITY;
    public isTouching = false;
    public isDragging = false;
    private _pressedY = 0;
    private _lastY = 0;
    private _movedRows = 0;
    private _speed = 0;

    public press(scroller: Entity, y: number): void {
        this.scroller = scroller;
        this.isDragging = false;
        this._pressedY = y;
        this._lastY = y;
        this._movedRows = 0;
        this._speed = 0;
    }

    public move(y: number): void {
        if (!this.isDragging && Math.abs(y - this._pressedY) < DRAG_START_ROWS) return;
        this.isDragging = true;
        this._movedRows += this._lastY - y;
        this._lastY = y;
    }

    public letGo(): void {
        this.scroller = NULL_ENTITY;
        this.isDragging = false;
        this._movedRows = 0;
        this._speed = 0;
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
}
