import {AABB_MAX_X, AABB_MAX_Y, AABB_MIN_X, AABB_MIN_Y, AABB_STRIDE} from "../datatypes/aabb";
import {collidePartsInto} from "../physics/contacts/collideParts";
import {NO_MANIFOLD} from "../physics/contacts/contactManifolds";
import type {ContactManifolds} from "../physics/contacts/contactManifolds";
import {ShapeRecords} from "../physics/shapeRecords";
import {shapesOverlap} from "../physics/shapeOverlap";
import {SHAPE_TILES} from "./tileSolids";
import type {TileSolids} from "./tileSolids";

const ONLY = 0;
const UPWARD = -1, DOWNWARD = 1, LEFTWARD = -1, RIGHTWARD = 1;
const FROM_A_TO_TILES = -1, FROM_TILES_TO_B = 1;
const MOST_TILES_DEEP = 4;

let wall: ShapeRecords | undefined;

function wallRecords(): ShapeRecords {
    return wall ??= new ShapeRecords(1);
}

export function solidsOf(shapes: ShapeRecords, shape: number): TileSolids {
    return shapes.extras[shape] as TileSolids;
}

class TileCollision {
    private _out: ContactManifolds | undefined;
    private _a: ShapeRecords | undefined;
    private _b: ShapeRecords | undefined;
    private _ia = ONLY;
    private _ib = ONLY;
    private _ignoreZ = false;
    private _outward = FROM_TILES_TO_B;

    public collide(out: ContactManifolds, a: ShapeRecords, ia: number, b: ShapeRecords, ib: number, ignoreZ: boolean): number {
        const tilesAreB = b.kind[ib] === SHAPE_TILES, body = tilesAreB ? a : b, first = out.count, o = (tilesAreB ? ia : ib) * AABB_STRIDE;
        const solids = tilesAreB ? solidsOf(b, ib) : solidsOf(a, ia);
        this._out = out;
        this._a = a;
        this._b = b;
        this._ia = ia;
        this._ib = ib;
        this._ignoreZ = ignoreZ;
        this._outward = tilesAreB ? FROM_A_TO_TILES : FROM_TILES_TO_B;
        const firstColumn = Math.max(0, solids.columnAt(body.bounds[o + AABB_MIN_X])), lastColumn = Math.min(solids.columns - 1, solids.columnAt(body.bounds[o + AABB_MAX_X]));
        const firstRow = Math.max(0, solids.rowAt(body.bounds[o + AABB_MIN_Y])), lastRow = Math.min(solids.rows - 1, solids.rowAt(body.bounds[o + AABB_MAX_Y]));
        for (let row = firstRow - 1; row <= lastRow; row++) this.collideFloors(solids, row, UPWARD, firstColumn, lastColumn);
        for (let row = firstRow; row <= lastRow + 1; row++) this.collideFloors(solids, row, DOWNWARD, firstColumn, lastColumn);
        for (let column = firstColumn - 1; column <= lastColumn; column++) this.collideWalls(solids, column, LEFTWARD, firstRow, lastRow);
        for (let column = firstColumn; column <= lastColumn + 1; column++) this.collideWalls(solids, column, RIGHTWARD, firstRow, lastRow);
        this._out = this._a = this._b = undefined;
        return out.count > first ? first : NO_MANIFOLD;
    }

    private collideFloors(solids: TileSolids, row: number, side: number, firstColumn: number, lastColumn: number): void {
        const isOpen = (column: number): boolean => solids.isSolid(column, row) && !solids.isSolid(column, row + side);
        for (let column = firstColumn; column <= lastColumn; column++) {
            if (!isOpen(column)) continue;
            const start = isOpen(column - 1) ? column - 1 : column;
            while (column <= lastColumn && isOpen(column + 1)) column++;
            let deepest = row;
            while (Math.abs(deepest - row) < MOST_TILES_DEEP && solids.areSolid(start, deepest - side, column, deepest - side)) deepest -= side;
            solids.placeBox(wallRecords(), ONLY, start, Math.min(row, deepest), column + 1, Math.max(row, deepest) + 1);
            this.keepContactFacing(0, side);
        }
    }

    private collideWalls(solids: TileSolids, column: number, side: number, firstRow: number, lastRow: number): void {
        const isOpen = (row: number): boolean => solids.isSolid(column, row) && !solids.isSolid(column + side, row);
        for (let row = firstRow; row <= lastRow; row++) {
            if (!isOpen(row)) continue;
            const start = isOpen(row - 1) ? row - 1 : row;
            while (row <= lastRow && isOpen(row + 1)) row++;
            let deepest = column;
            while (Math.abs(deepest - column) < MOST_TILES_DEEP && solids.areSolid(deepest - side, start, deepest - side, row)) deepest -= side;
            solids.placeBox(wallRecords(), ONLY, Math.min(column, deepest), start, Math.max(column, deepest) + 1, row + 1);
            this.keepContactFacing(side, 0);
        }
    }

    private keepContactFacing(sideX: number, sideY: number): void {
        const out = this._out!, a = this._a!, b = this._b!, ignoreZ = this._ignoreZ;
        const manifold = this._outward === FROM_A_TO_TILES ? collidePartsInto(out, a, this._ia, wallRecords(), ONLY, ignoreZ) : collidePartsInto(out, wallRecords(), ONLY, b, this._ib, ignoreZ);
        if (manifold === NO_MANIFOLD) return;
        const x = out.normalX[manifold], y = out.normalY[manifold], outward = (x * sideX + y * sideY) * this._outward;
        const isSteepest = sideX === 0 ? Math.abs(y) >= Math.abs(x) : Math.abs(x) > Math.abs(y);
        if (outward <= 0 || !isSteepest) out.dropNewest();
    }
}

const collision = new TileCollision();

export function collideTilesInto(out: ContactManifolds, a: ShapeRecords, ia: number, b: ShapeRecords, ib: number, ignoreZ: boolean): number {
    return collision.collide(out, a, ia, b, ib, ignoreZ);
}

export function tilesOverlap(a: ShapeRecords, ia: number, b: ShapeRecords, ib: number): boolean {
    const tilesAreB = b.kind[ib] === SHAPE_TILES, body = tilesAreB ? a : b, index = tilesAreB ? ia : ib, o = index * AABB_STRIDE, solids = tilesAreB ? solidsOf(b, ib) : solidsOf(a, ia);
    const lastColumn = solids.columnAt(body.bounds[o + AABB_MAX_X]), lastRow = solids.rowAt(body.bounds[o + AABB_MAX_Y]);
    for (let row = solids.rowAt(body.bounds[o + AABB_MIN_Y]); row <= lastRow; row++) {
        for (let column = solids.columnAt(body.bounds[o + AABB_MIN_X]); column <= lastColumn; column++) {
            if (!solids.isSolid(column, row)) continue;
            solids.placeBox(wallRecords(), ONLY, column, row, column + 1, row + 1);
            if (shapesOverlap(body, index, wallRecords(), ONLY)) return true;
        }
    }
    return false;
}
