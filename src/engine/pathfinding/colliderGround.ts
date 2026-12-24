import {AABB_MAX_X, AABB_MAX_Y, AABB_MIN_X, AABB_MIN_Y, AABB_STRIDE} from "../datatypes/aabb";
import {shapesOverlap} from "../physics/shapeOverlap";
import {SHAPE_AABB, ShapeRecords} from "../physics/shapeRecords";
import {firstCellFrom, lastCellUpTo} from "./cellLayer";
import type {CellLayer} from "./cellLayer";
import {LOWEST_WALK_COST} from "./pathGround";
import type {PathGround} from "./pathGround";
import type {PathGrid} from "./pathGrid";

const SOLID_CELLS_PER_CELL = 4;
const TOUCHING_CELLS = 0.02;
const HALF_DEPTH_UNITS = 1000;
const SOLID = 1;
const ONLY = 0;

export class ColliderGround implements PathGround, CellLayer {
    public readonly cellWidth: number;
    public readonly cellHeight: number;
    public readonly columns: number;
    public readonly rows: number;
    public readonly highestWalkCost = LOWEST_WALK_COST;
    public readonly solids: readonly CellLayer[] = [this];
    private readonly _square = new ShapeRecords(1);
    private _solid: Uint8Array;
    private _before: Uint8Array;

    public constructor(public readonly left: number, public readonly top: number, public readonly width: number, public readonly height: number, public readonly cellUnits: number) {
        this.cellWidth = this.cellHeight = cellUnits / SOLID_CELLS_PER_CELL;
        this.columns = Math.ceil(width / this.cellWidth);
        this.rows = Math.ceil(height / this.cellHeight);
        this._solid = new Uint8Array(this.columns * this.rows);
        this._before = new Uint8Array(this.columns * this.rows);
    }

    public stops(column: number, row: number): boolean {
        return this._solid[row * this.columns + column] === SOLID;
    }

    public walkCostAt(): number {
        return LOWEST_WALK_COST;
    }

    public draw(shapes: ShapeRecords, standing: readonly number[]): void {
        [this._solid, this._before] = [this._before, this._solid];
        this._solid.fill(0);
        for (const shape of standing) this.drawShape(shapes, shape);
    }

    public tellChangesTo(grid: PathGrid): void {
        let minColumn = Infinity, minRow = Infinity, maxColumn = -Infinity, maxRow = -Infinity;
        for (let cell = 0; cell < this._solid.length; cell++) {
            if (this._solid[cell] === this._before[cell]) continue;
            const column = cell % this.columns, row = (cell - column) / this.columns;
            minColumn = Math.min(minColumn, column);
            maxColumn = Math.max(maxColumn, column);
            minRow = Math.min(minRow, row);
            maxRow = row;
        }
        if (minColumn > maxColumn) return;
        grid.groundChanged(this.left + minColumn * this.cellWidth, this.top + minRow * this.cellHeight, this.left + (maxColumn + 1) * this.cellWidth, this.top + (maxRow + 1) * this.cellHeight);
    }

    private drawShape(shapes: ShapeRecords, shape: number): void {
        const {left, top, cellWidth, cellHeight, columns} = this, {bounds} = shapes, o = shape * AABB_STRIDE, touching = cellWidth * TOUCHING_CELLS;
        const isBox = shapes.kind[shape] === SHAPE_AABB, square = this._square;
        const lastRow = lastCellUpTo(bounds[o + AABB_MAX_Y] - touching, top, cellHeight, this.rows), lastColumn = lastCellUpTo(bounds[o + AABB_MAX_X] - touching, left, cellWidth, columns);
        const firstColumn = firstCellFrom(bounds[o + AABB_MIN_X] + touching, left, cellWidth);
        for (let row = firstCellFrom(bounds[o + AABB_MIN_Y] + touching, top, cellHeight); row <= lastRow; row++) {
            for (let column = firstColumn; column <= lastColumn; column++) {
                const x = left + column * cellWidth, y = top + row * cellHeight;
                if (!isBox) {
                    square.setAabb(ONLY, x + touching, y + touching, -HALF_DEPTH_UNITS, x + cellWidth - touching, y + cellHeight - touching, HALF_DEPTH_UNITS);
                    if (!shapesOverlap(shapes, shape, square, ONLY)) continue;
                }
                this._solid[row * columns + column] = SOLID;
            }
        }
    }
}
