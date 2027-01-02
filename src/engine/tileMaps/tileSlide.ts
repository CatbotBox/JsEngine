import type {TileMap} from "./tileMap";
import {pieceAlong} from "./tilePiece";

const HALF = 0.5;
const NO_DISTANCE = 0;
const ONE_STEP = 1;
const MOST_PUSHES_PER_STEP = 4;
const NO_TILE_SIDE = 0;
const TOUCHING_UNITS = 1e-9;

export interface TileKnowledge {
    isKnown(pieceColumn: number, pieceRow: number): boolean;
}

export const EVERY_TILE_KNOWN = undefined;

export class TileSlide {
    public x = NO_DISTANCE;
    public y = NO_DISTANCE;
    private _map!: TileMap;
    private _knowledge: TileKnowledge | undefined = EVERY_TILE_KNOWN;
    private _radius = NO_DISTANCE;
    private _pushX = NO_DISTANCE;
    private _pushY = NO_DISTANCE;
    private _deepest = NO_DISTANCE;

    public move(map: TileMap, fromX: number, fromY: number, alongX: number, alongY: number, radiusUnits: number, knowledgeOrNoneForAll: TileKnowledge | undefined = EVERY_TILE_KNOWN): this {
        this.x = fromX;
        this.y = fromY;
        const tileWidth = map.tileSet?.tileWidthUnits ?? NO_TILE_SIDE, tileHeight = map.tileSet?.tileHeightUnits ?? NO_TILE_SIDE;
        if (tileWidth === NO_TILE_SIDE || tileHeight === NO_TILE_SIDE) {
            this.x += alongX;
            this.y += alongY;
            return this;
        }
        this._map = map;
        this._knowledge = knowledgeOrNoneForAll;
        this._radius = radiusUnits;
        const longestStep = HALF * Math.min(tileWidth, tileHeight, radiusUnits), steps = Math.max(ONE_STEP, Math.ceil(Math.hypot(alongX, alongY) / longestStep));
        for (let step = 0; step < steps; step++) {
            const freeX = this.x, freeY = this.y;
            this.x += alongX / steps;
            this.y += alongY / steps;
            if (this.leavesSolidTiles(tileWidth, tileHeight)) continue;
            this.x = freeX;
            this.y = freeY;
            break;
        }
        return this;
    }

    public isFree(map: TileMap, x: number, y: number, radiusUnits: number, knowledgeOrNoneForAll: TileKnowledge | undefined = EVERY_TILE_KNOWN): boolean {
        if (map.tileSet === undefined) return true;
        this._map = map;
        this._knowledge = knowledgeOrNoneForAll;
        this._radius = radiusUnits;
        this.x = x;
        this.y = y;
        this.findDeepest(map.tileSet.tileWidthUnits, map.tileSet.tileHeightUnits);
        return this._deepest <= TOUCHING_UNITS;
    }

    private leavesSolidTiles(tileWidth: number, tileHeight: number): boolean {
        for (let push = 0; push < MOST_PUSHES_PER_STEP; push++) {
            this.findDeepest(tileWidth, tileHeight);
            if (this._deepest <= TOUCHING_UNITS) return true;
            this.x += this._pushX;
            this.y += this._pushY;
        }
        this.findDeepest(tileWidth, tileHeight);
        return this._deepest <= TOUCHING_UNITS;
    }

    private findDeepest(tileWidth: number, tileHeight: number): void {
        const {leftUnits, topUnits} = this._map, radius = this._radius, x = this.x - leftUnits, y = this.y - topUnits;
        this._deepest = NO_DISTANCE;
        const lastColumn = Math.floor((x + radius) / tileWidth), lastRow = Math.floor((y + radius) / tileHeight);
        for (let row = Math.floor((y - radius) / tileHeight); row <= lastRow; row++) {
            for (let column = Math.floor((x - radius) / tileWidth); column <= lastColumn; column++) {
                if (this.isSolid(column, row)) this.measure(x, y, column, row, tileWidth, tileHeight);
            }
        }
    }

    private isSolid(column: number, row: number): boolean {
        return this._knowledge?.isKnown(pieceAlong(column), pieceAlong(row)) === false || this._map.tileIn(column, row)?.solid === true;
    }

    private measure(x: number, y: number, column: number, row: number, tileWidth: number, tileHeight: number): void {
        const left = column * tileWidth, top = row * tileHeight, right = left + tileWidth, bottom = top + tileHeight;
        const awayX = x - Math.min(Math.max(x, left), right), awayY = y - Math.min(Math.max(y, top), bottom), distance = Math.hypot(awayX, awayY);
        if (distance > NO_DISTANCE) {
            const depth = this._radius - distance;
            this.keepDeepest(depth, awayX / distance * depth, awayY / distance * depth);
            return;
        }
        if (!this.isSolid(column - 1, row)) this.keepShortestWayOut(left - this._radius - x, NO_DISTANCE);
        if (!this.isSolid(column + 1, row)) this.keepShortestWayOut(right + this._radius - x, NO_DISTANCE);
        if (!this.isSolid(column, row - 1)) this.keepShortestWayOut(NO_DISTANCE, top - this._radius - y);
        if (!this.isSolid(column, row + 1)) this.keepShortestWayOut(NO_DISTANCE, bottom + this._radius - y);
        if (this._deepest < this._radius) this.keepDeepest(this._radius, NO_DISTANCE, NO_DISTANCE);
    }

    private keepShortestWayOut(pushX: number, pushY: number): void {
        const depth = Math.abs(pushX) + Math.abs(pushY);
        if (this._deepest >= this._radius && depth >= this._deepest) return;
        this._deepest = depth;
        this._pushX = pushX;
        this._pushY = pushY;
    }

    private keepDeepest(depth: number, pushX: number, pushY: number): void {
        if (depth <= this._deepest) return;
        this._deepest = depth;
        this._pushX = pushX;
        this._pushY = pushY;
    }
}
