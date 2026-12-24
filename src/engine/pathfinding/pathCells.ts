import {HALF} from "../math/units";
import {lineMeets} from "./cellLayer";
import type {CellLayer} from "./cellLayer";
import {BLOCKED, LOWEST_WALK_COST} from "./pathGround";
import type {PathGround} from "./pathGround";
import {setWaypoint} from "./waypoint";
import type {Waypoint} from "./waypoint";

export const NO_CELL = -1;
export const STRAIGHT_MOVES = 4;
export const TIGHT_FACTOR = 2;

const NOT_LOOKED_AT = -1;
const BORDER_CELLS = 1;
const TOUCHING_CELLS = 0.02;
const SAME_SPOT_CELLS = 0.001;
const NO_EXITS = 0;
const SPOTS_ACROSS = 5;
const SPOTS_FROM_CENTER = 2;
const SPOT_STEP_CELLS = 0.2475;
const CENTER_SPOT = 12;
const ROOMY_FACTOR = 1;

function spotColumn(spot: number): number {
    return spot % SPOTS_ACROSS - SPOTS_FROM_CENTER;
}

function spotRow(spot: number): number {
    return Math.floor(spot / SPOTS_ACROSS) - SPOTS_FROM_CENTER;
}

function spotDistance(spot: number): number {
    return spotColumn(spot) ** 2 + spotRow(spot) ** 2;
}

function spotsByDistance(): readonly number[] {
    return Array.from({length: SPOTS_ACROSS * SPOTS_ACROSS}, (_, spot) => spot).sort((a, b) => spotDistance(a) - spotDistance(b));
}

export class PathCells implements CellLayer {
    public readonly left: number;
    public readonly top: number;
    public readonly cellWidth: number;
    public readonly cellHeight: number;
    public readonly columns: number;
    public readonly rows: number;
    public readonly moves: readonly number[];
    public readonly fieldCosts: Int16Array;
    private readonly _stride: number;
    private readonly _halfWidth: number;
    private readonly _touching: number;
    private readonly _reachCells: number;
    private readonly _walkCosts: Int16Array;
    private readonly _spots: Uint8Array;
    private readonly _exits: Int16Array;
    private readonly _spotsByDistance = spotsByDistance();
    private readonly _corner: Waypoint = {x: 0, y: 0};
    private _dearest = LOWEST_WALK_COST;

    public constructor(public readonly ground: PathGround, public readonly cellUnits: number, public readonly radiusUnits: number) {
        this.left = ground.left;
        this.top = ground.top;
        this.cellWidth = this.cellHeight = cellUnits;
        this.columns = Math.ceil(ground.width / cellUnits);
        this.rows = Math.ceil(ground.height / cellUnits);
        const stride = this._stride = this.columns + BORDER_CELLS + BORDER_CELLS;
        this.moves = [1, -1, stride, -stride, stride + 1, stride - 1, 1 - stride, -stride - 1];
        this._touching = cellUnits * TOUCHING_CELLS;
        this._halfWidth = Math.max(this._touching, radiusUnits - this._touching);
        this._reachCells = Math.ceil(radiusUnits / cellUnits + HALF);
        this._walkCosts = new Int16Array(stride * (this.rows + BORDER_CELLS + BORDER_CELLS)).fill(BLOCKED);
        this._spots = new Uint8Array(this.count);
        this.fieldCosts = new Int16Array(this.count);
        this._exits = new Int16Array(this.count).fill(NOT_LOOKED_AT);
        for (let row = 0; row < this.rows; row++) this._walkCosts.fill(NOT_LOOKED_AT, this.cellIn(0, row), this.cellIn(this.columns, row));
    }

    public get count(): number {
        return this._walkCosts.length;
    }

    public walkCostOf(cell: number): number {
        if (this._walkCosts[cell] === NOT_LOOKED_AT) this.lookAt(cell);
        return this._walkCosts[cell];
    }

    public isKnown(cell: number): boolean {
        return this._exits[cell] !== NOT_LOOKED_AT;
    }

    public exitsOf(cell: number): number {
        const known = this._exits[cell];
        return known === NOT_LOOKED_AT ? this._exits[cell] = this.findExits(cell) : known;
    }

    public xOf(cell: number): number {
        return this.left + (cell % this._stride - BORDER_CELLS + HALF + spotColumn(this._spots[cell]) * SPOT_STEP_CELLS) * this.cellUnits;
    }

    public yOf(cell: number): number {
        return this.top + (Math.floor(cell / this._stride) - BORDER_CELLS + HALF + spotRow(this._spots[cell]) * SPOT_STEP_CELLS) * this.cellUnits;
    }

    public isSpotOf(cell: number, x: number, y: number): boolean {
        const near = this.cellUnits * SAME_SPOT_CELLS;
        return Math.abs(this.xOf(cell) - x) <= near && Math.abs(this.yOf(cell) - y) <= near;
    }

    public openCellNear(x: number, y: number): number {
        const column = Math.floor((x - this.left) / this.cellUnits), row = Math.floor((y - this.top) / this.cellUnits), reach = this._reachCells;
        if (this.isOpen(column, row)) return this.cellIn(column, row);
        let nearest = NO_CELL, nearestSquared = Infinity;
        for (let nextRow = row - reach; nextRow <= row + reach; nextRow++) {
            for (let nextColumn = column - reach; nextColumn <= column + reach; nextColumn++) {
                if (!this.isOpen(nextColumn, nextRow)) continue;
                const cell = this.cellIn(nextColumn, nextRow), dx = this.xOf(cell) - x, dy = this.yOf(cell) - y, squared = dx * dx + dy * dy;
                if (squared >= nearestSquared) continue;
                nearest = cell;
                nearestSquared = squared;
            }
        }
        return nearest;
    }

    public fitsAlong(fromX: number, fromY: number, toX: number, toY: number): boolean {
        for (const layer of this.ground.solids) if (lineMeets(layer, fromX, fromY, toX, toY, this._halfWidth)) return false;
        return true;
    }

    public firstLegTo(fromX: number, fromY: number, toX: number, toY: number, into: Waypoint): boolean {
        if (this.fitsAlong(fromX, fromY, toX, toY)) setWaypoint(into, toX, toY);
        else if (this.fitsAlong(fromX, fromY, toX, fromY) && this.fitsAlong(toX, fromY, toX, toY)) setWaypoint(into, toX, fromY, {x: toX, y: toY});
        else if (this.fitsAlong(fromX, fromY, fromX, toY) && this.fitsAlong(fromX, toY, toX, toY)) setWaypoint(into, fromX, toY, {x: toX, y: toY});
        else return false;
        return true;
    }

    public isLineClear(fromX: number, fromY: number, toX: number, toY: number, dearest: number): boolean {
        if (!this.fitsAlong(fromX, fromY, toX, toY)) return false;
        if (this.ground.highestWalkCost <= dearest) return true;
        this._dearest = dearest;
        return !lineMeets(this, fromX, fromY, toX, toY, this._touching);
    }

    public stops(column: number, row: number): boolean {
        return this.walkCostOf(this.cellIn(column, row)) > this._dearest;
    }

    public lookAgain(minX: number, minY: number, maxX: number, maxY: number, onChanged: (cell: number) => void): void {
        const looked = this.knownCellsNear(minX, minY, maxX, maxY, this._halfWidth + this.cellUnits * HALF + this.cellUnits);
        const before = looked.map(cell => [this._walkCosts[cell], this._spots[cell], this._exits[cell]] as const);
        for (const cell of looked) {
            this.lookAt(cell);
            this._exits[cell] = NOT_LOOKED_AT;
        }
        looked.forEach((cell, k) => {
            const [walkCost, spot, exits] = before[k];
            if (walkCost !== this._walkCosts[cell] || spot !== this._spots[cell] || (exits !== NOT_LOOKED_AT && exits !== this.exitsOf(cell))) onChanged(cell);
        });
    }

    private knownCellsNear(minX: number, minY: number, maxX: number, maxY: number, reach: number): number[] {
        const cells: number[] = [], columnOf = (x: number): number => Math.min(this.columns - 1, Math.max(0, Math.floor((x - this.left) / this.cellUnits)));
        const rowOf = (y: number): number => Math.min(this.rows - 1, Math.max(0, Math.floor((y - this.top) / this.cellUnits)));
        const lastColumn = columnOf(maxX + reach), lastRow = rowOf(maxY + reach);
        for (let row = rowOf(minY - reach); row <= lastRow; row++) {
            for (let column = columnOf(minX - reach); column <= lastColumn; column++) if (this._walkCosts[this.cellIn(column, row)] !== NOT_LOOKED_AT) cells.push(this.cellIn(column, row));
        }
        return cells;
    }

    private cellIn(column: number, row: number): number {
        return (row + BORDER_CELLS) * this._stride + column + BORDER_CELLS;
    }

    private isOpen(column: number, row: number): boolean {
        return column >= 0 && row >= 0 && column < this.columns && row < this.rows && this.walkCostOf(this.cellIn(column, row)) !== BLOCKED;
    }

    private lookAt(cell: number): void {
        this._walkCosts[cell] = BLOCKED;
        for (const spot of this._spotsByDistance) {
            this._spots[cell] = spot;
            const x = this.xOf(cell), y = this.yOf(cell);
            if (!this.fitsAlong(x, y, x, y)) continue;
            this._walkCosts[cell] = this.ground.walkCostAt(x, y);
            this.fieldCosts[cell] = this._walkCosts[cell] * (spot === CENTER_SPOT ? ROOMY_FACTOR : TIGHT_FACTOR);
            return;
        }
    }

    private findExits(cell: number): number {
        if (this.walkCostOf(cell) === BLOCKED) return NO_EXITS;
        const x = this.xOf(cell), y = this.yOf(cell);
        return this.moves.reduce((exits, move, k) => {
            const next = cell + move;
            if (this.walkCostOf(next) === BLOCKED) return exits;
            const isFree = move > 0 ? this.firstLegTo(x, y, this.xOf(next), this.yOf(next), this._corner) : this.firstLegTo(this.xOf(next), this.yOf(next), x, y, this._corner);
            return isFree ? exits | 1 << k : exits;
        }, NO_EXITS);
    }
}
