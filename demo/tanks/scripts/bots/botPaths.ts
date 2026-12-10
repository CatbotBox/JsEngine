import {Resource} from "@jsengine/engine/core";
import {NO_BLOCK} from "../arenaBlocks";
import type {ArenaBlocks} from "../arenaBlocks";

export interface Waypoint {
    x: number;
    y: number;
}

const HALF = 0.5;
const FREE = 1;
const BLOCKED = 0;
const UNREACHED = -1;
const TARGET_STEPS = 0;
const ONE_STEP = 1;
const NO_CELL = -1;
const NOT_CACHED = -1;
const NO_LAYOUT = Number.NaN;
const CACHED_FIELDS = 8;
const STEP_XS: readonly number[] = [1, -1, 0, 0, 1, 1, -1, -1];
const STEP_YS: readonly number[] = [0, 0, 1, -1, 1, -1, 1, -1];

export class BotPaths extends Resource {
    private _free = new Uint8Array(0);
    private _queue = new Int32Array(0);
    private readonly _fields: Int32Array[] = [];
    private readonly _fieldCells: number[] = [];
    private _nextField = 0;
    private _layoutKey = NO_LAYOUT;
    private _widthUnits = 0;
    private _heightUnits = 0;
    private _cellUnits = 0;
    private _halfUnits = 0;
    private _columns = 0;
    private _rows = 0;
    private _minX = 0;
    private _minY = 0;

    public prepare(blocks: ArenaBlocks, widthUnits: number, heightUnits: number, cellUnits: number, tankHalfUnits: number): void {
        const key = blocks.layoutKey();
        if (key === this._layoutKey && widthUnits === this._widthUnits && heightUnits === this._heightUnits && cellUnits === this._cellUnits && tankHalfUnits === this._halfUnits) return;
        this._layoutKey = key;
        this._widthUnits = widthUnits;
        this._heightUnits = heightUnits;
        this._cellUnits = cellUnits;
        this._halfUnits = tankHalfUnits;
        this._columns = Math.ceil(widthUnits / cellUnits);
        this._rows = Math.ceil(heightUnits / cellUnits);
        this._minX = -widthUnits * HALF;
        this._minY = -heightUnits * HALF;
        const cells = this._columns * this._rows;
        this._free = new Uint8Array(cells);
        this._queue = new Int32Array(cells);
        this._fields.length = this._fieldCells.length = 0;
        this._nextField = 0;
        for (let cell = 0; cell < cells; cell++) {
            this._free[cell] = blocks.blockOverlapping(this.centerXOf(cell), this.centerYOf(cell), tankHalfUnits, tankHalfUnits) === NO_BLOCK ? FREE : BLOCKED;
        }
    }

    public waypointToward(blocks: ArenaBlocks, fromX: number, fromY: number, targetX: number, targetY: number, lookaheadCells: number, into: Waypoint): boolean {
        const target = this.nearestFreeCell(targetX, targetY), start = this.nearestFreeCell(fromX, fromY);
        if (target === NO_CELL || start === NO_CELL) return false;
        const field = this.fieldTo(target);
        if (field[start] === UNREACHED) return false;
        let current = start, chosen = start;
        for (let step = 0; step < lookaheadCells && current !== target; step++) {
            current = this.downhillOf(field, current);
            if (!blocks.isSegmentClear(fromX, fromY, this.centerXOf(current), this.centerYOf(current), this._halfUnits)) break;
            chosen = current;
        }
        if (chosen === start) chosen = this.downhillOf(field, start);
        into.x = this.centerXOf(chosen);
        into.y = this.centerYOf(chosen);
        return true;
    }

    private fieldTo(target: number): Int32Array {
        const cached = this._fieldCells.indexOf(target);
        if (cached !== NOT_CACHED) return this._fields[cached];
        const slot = this._nextField;
        this._nextField = (this._nextField + ONE_STEP) % CACHED_FIELDS;
        if (this._fields.length <= slot) this._fields.push(new Int32Array(this._free.length));
        this._fieldCells[slot] = target;
        return this.spread(this._fields[slot], target);
    }

    private spread(field: Int32Array, target: number): Int32Array {
        const queue = this._queue;
        field.fill(UNREACHED);
        field[target] = TARGET_STEPS;
        let head = 0, tail = 0;
        queue[tail++] = target;
        while (head < tail) {
            const cell = queue[head++];
            for (let move = 0; move < STEP_XS.length; move++) {
                const next = this.stepFrom(cell, move);
                if (next === NO_CELL || field[next] !== UNREACHED) continue;
                field[next] = field[cell] + ONE_STEP;
                queue[tail++] = next;
            }
        }
        return field;
    }

    private downhillOf(field: Int32Array, cell: number): number {
        let best = cell;
        for (let move = 0; move < STEP_XS.length; move++) {
            const next = this.stepFrom(cell, move);
            if (next !== NO_CELL && field[next] !== UNREACHED && field[next] < field[best]) best = next;
        }
        return best;
    }

    private stepFrom(cell: number, move: number): number {
        const column = cell % this._columns, row = (cell - column) / this._columns;
        const nextColumn = column + STEP_XS[move], nextRow = row + STEP_YS[move];
        if (!this.isFreeAt(nextColumn, nextRow)) return NO_CELL;
        if (!this.isFreeAt(nextColumn, row) || !this.isFreeAt(column, nextRow)) return NO_CELL;
        return nextRow * this._columns + nextColumn;
    }

    private isFreeAt(column: number, row: number): boolean {
        return column >= 0 && row >= 0 && column < this._columns && row < this._rows && this._free[row * this._columns + column] === FREE;
    }

    private nearestFreeCell(x: number, y: number): number {
        const column = Math.floor((x - this._minX) / this._cellUnits), row = Math.floor((y - this._minY) / this._cellUnits);
        if (this.isFreeAt(column, row)) return row * this._columns + column;
        for (let move = 0; move < STEP_XS.length; move++) {
            if (this.isFreeAt(column + STEP_XS[move], row + STEP_YS[move])) return (row + STEP_YS[move]) * this._columns + column + STEP_XS[move];
        }
        return NO_CELL;
    }

    private centerXOf(cell: number): number {
        return this._minX + (cell % this._columns + HALF) * this._cellUnits;
    }

    private centerYOf(cell: number): number {
        return this._minY + (Math.floor(cell / this._columns) + HALF) * this._cellUnits;
    }
}
