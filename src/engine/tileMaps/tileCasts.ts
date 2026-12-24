import {AABB_STRIDE} from "../datatypes/aabb";
import {ShapeRecords} from "../physics/shapeRecords";
import {NO_HIT, sphereCastAabbDistance} from "../physics/shapes/rayCasts";
import {writeSphereCastAabbContact} from "../physics/shapes/rayContacts";
import {solidsOf} from "./tileContacts";

const ONLY = 0;
const FIRST = 0;

let nearest: ShapeRecords | undefined;
let nearestColumn = FIRST, nearestRow = FIRST;

function nearestTile(): ShapeRecords {
    return nearest ??= new ShapeRecords(1);
}

function distanceToNext(from: number, direction: number, first: number, size: number, index: number): number {
    return direction === 0 ? Infinity : (first + (index + (direction > 0 ? 1 : 0)) * size - from) / direction;
}

export function tileCastDistance(shapes: ShapeRecords, shape: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, castRadius: number, limit: number): number {
    const solids = solidsOf(shapes, shape), tile = nearestTile(), {left, top, tileWidth, tileHeight} = solids;
    const reachX = Math.ceil(castRadius / tileWidth), reachY = Math.ceil(castRadius / tileHeight);
    let entered = sphereCastAabbDistance(ox, oy, oz, dx, dy, dz, castRadius, limit, shapes.bounds, shape * AABB_STRIDE), best = NO_HIT;
    if (entered === NO_HIT) return NO_HIT;
    let column = solids.columnAt(ox + dx * entered), row = solids.rowAt(oy + dy * entered);
    const isPast = (index: number, direction: number, reach: number, count: number): boolean => direction > 0 ? index - reach >= count : direction < 0 && index + reach < 0;
    while (entered <= limit && entered < Infinity && (best === NO_HIT || entered < best) && !isPast(column, dx, reachX, solids.columns) && !isPast(row, dy, reachY, solids.rows)) {
        for (let y = row - reachY; y <= row + reachY; y++) {
            for (let x = column - reachX; x <= column + reachX; x++) {
                if (!solids.isSolid(x, y)) continue;
                solids.placeBox(tile, ONLY, x, y, x + 1, y + 1);
                const distance = sphereCastAabbDistance(ox, oy, oz, dx, dy, dz, castRadius, limit, tile.bounds, ONLY * AABB_STRIDE);
                if (distance === NO_HIT || (best !== NO_HIT && distance >= best)) continue;
                best = distance;
                nearestColumn = x;
                nearestRow = y;
            }
        }
        const nextX = distanceToNext(ox, dx, left, tileWidth, column), nextY = distanceToNext(oy, dy, top, tileHeight, row);
        entered = Math.min(nextX, nextY);
        if (nextX <= nextY) column += Math.sign(dx);
        else row += Math.sign(dy);
    }
    return best;
}

export function writeTileCastContact(shapes: ShapeRecords, shape: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, castRadius: number, distance: number, out: Float64Array): void {
    const tile = nearestTile();
    tileCastDistance(shapes, shape, ox, oy, oz, dx, dy, dz, castRadius, distance);
    solidsOf(shapes, shape).placeBox(tile, ONLY, nearestColumn, nearestRow, nearestColumn + 1, nearestRow + 1);
    writeSphereCastAabbContact(ox, oy, oz, dx, dy, dz, castRadius, distance, tile.bounds, ONLY * AABB_STRIDE, out);
}
