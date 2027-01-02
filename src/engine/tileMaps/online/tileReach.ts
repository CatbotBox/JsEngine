import {relevancyExitRadiusOf} from "../../network/ghostRelevancy";
import type {TileMap} from "../tileMap";
import {FARTHEST_TILE, PIECE_TILES} from "../tilePiece";

const FARTHEST_PIECE = FARTHEST_TILE / PIECE_TILES;
const NOTHING_BETWEEN = 0;

export interface PiecePlace {
    readonly column: number;
    readonly row: number;
    readonly distance: number;
}

export class TileReach {
    public x = 0;
    public y = 0;
    private _pieceWidth = 0;
    private _pieceHeight = 0;
    private _radius = 0;

    public look(map: TileMap, xUnits: number, yUnits: number, radiusUnits: number): boolean {
        if (map.tileSet === undefined) return false;
        this.x = xUnits - map.leftUnits;
        this.y = yUnits - map.topUnits;
        this._pieceWidth = map.tileSet.tileWidthUnits * PIECE_TILES;
        this._pieceHeight = map.tileSet.tileHeightUnits * PIECE_TILES;
        this._radius = radiusUnits;
        return Number.isFinite(this.x) && Number.isFinite(this.y) && radiusUnits > NOTHING_BETWEEN;
    }

    public distanceTo(column: number, row: number): number {
        const left = column * this._pieceWidth - this.x, top = row * this._pieceHeight - this.y;
        return Math.hypot(Math.max(left, NOTHING_BETWEEN, -left - this._pieceWidth), Math.max(top, NOTHING_BETWEEN, -top - this._pieceHeight));
    }

    public isLeftBehind(column: number, row: number): boolean {
        return this.distanceTo(column, row) > relevancyExitRadiusOf(this._radius);
    }

    public within(): PiecePlace[] {
        const places: PiecePlace[] = [], {x, y, _radius: radius, _pieceWidth: width, _pieceHeight: height} = this;
        const firstColumn = Math.max(-FARTHEST_PIECE, Math.floor((x - radius) / width)), lastColumn = Math.min(FARTHEST_PIECE - 1, Math.floor((x + radius) / width));
        const firstRow = Math.max(-FARTHEST_PIECE, Math.floor((y - radius) / height)), lastRow = Math.min(FARTHEST_PIECE - 1, Math.floor((y + radius) / height));
        for (let row = firstRow; row <= lastRow; row++) for (let column = firstColumn; column <= lastColumn; column++) {
            const distance = this.distanceTo(column, row);
            if (distance <= radius) places.push({column, row, distance});
        }
        return places;
    }
}
