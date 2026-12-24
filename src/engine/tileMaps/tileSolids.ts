import type {ShapeRecords} from "../physics/shapeRecords";
import {CHUNK_TILES} from "./tileMap";
import type {TileMap} from "./tileMap";
import type {TileKind} from "./tileSet";

export const SHAPE_TILES = 5;

const HALF_DEPTH_UNITS = 1000;
const DEPTHS_TOLD_APART = 1024;
const NO_VERSION = -1;
const SOLID = 1;

export class TileSolids {
    public columns = 0;
    public rows = 0;
    public left = 0;
    public top = 0;
    public tileWidth = 0;
    public tileHeight = 0;
    private _solid = new Uint8Array(0);
    private _tiles: readonly TileKind[] | undefined;
    private _version = NO_VERSION;
    private _chunkVersions = new Float64Array(0);
    private _changes = 0;

    public read(map: TileMap, left: number, top: number): void {
        const {tileSet, columns, rowCount: rows} = map;
        this.left = left;
        this.top = top;
        this.tileWidth = tileSet?.tileWidthUnits ?? 0;
        this.tileHeight = tileSet?.tileHeightUnits ?? 0;
        if (tileSet?.tiles !== this._tiles || columns !== this.columns || rows !== this.rows) this.startAnew(tileSet?.tiles, columns, rows, map.chunkColumns * map.chunkRows);
        else if (map.version === this._version) return;
        this._version = map.version;
        let hasChanged = false;
        for (let chunk = 0; chunk < this._chunkVersions.length; chunk++) {
            if (map.chunkVersion(chunk) === this._chunkVersions[chunk]) continue;
            this._chunkVersions[chunk] = map.chunkVersion(chunk);
            hasChanged = this.readChunk(map, chunk % map.chunkColumns * CHUNK_TILES, Math.floor(chunk / map.chunkColumns) * CHUNK_TILES) || hasChanged;
        }
        if (hasChanged) this._changes = (this._changes + 1) % DEPTHS_TOLD_APART;
    }

    public isSolid(column: number, row: number): boolean {
        return column >= 0 && row >= 0 && column < this.columns && row < this.rows && this._solid[row * this.columns + column] === SOLID;
    }

    public areSolid(firstColumn: number, firstRow: number, lastColumn: number, lastRow: number): boolean {
        for (let row = firstRow; row <= lastRow; row++) for (let column = firstColumn; column <= lastColumn; column++) if (!this.isSolid(column, row)) return false;
        return true;
    }

    public columnAt(x: number): number {
        return Math.floor((x - this.left) / this.tileWidth);
    }

    public rowAt(y: number): number {
        return Math.floor((y - this.top) / this.tileHeight);
    }

    public placeBox(out: ShapeRecords, index: number, firstColumn: number, firstRow: number, endColumn: number, endRow: number): void {
        out.setAabb(index, this.left + firstColumn * this.tileWidth, this.top + firstRow * this.tileHeight, -HALF_DEPTH_UNITS,
            this.left + endColumn * this.tileWidth, this.top + endRow * this.tileHeight, HALF_DEPTH_UNITS);
    }

    public placeWhole(out: ShapeRecords, index: number): void {
        out.setAabb(index, this.left, this.top, -HALF_DEPTH_UNITS, this.left + this.columns * this.tileWidth, this.top + this.rows * this.tileHeight, HALF_DEPTH_UNITS + this._changes);
        out.kind[index] = SHAPE_TILES;
        out.extras[index] = this;
    }

    private startAnew(tiles: readonly TileKind[] | undefined, columns: number, rows: number, chunks: number): void {
        this._tiles = tiles;
        this.columns = columns;
        this.rows = rows;
        this._solid = new Uint8Array(columns * rows);
        this._chunkVersions = new Float64Array(chunks).fill(NO_VERSION);
    }

    private readChunk(map: TileMap, firstColumn: number, firstRow: number): boolean {
        const endColumn = Math.min(this.columns, firstColumn + CHUNK_TILES), endRow = Math.min(this.rows, firstRow + CHUNK_TILES);
        let hasChanged = false;
        for (let row = firstRow; row < endRow; row++) {
            for (let cell = row * this.columns + firstColumn; cell < row * this.columns + endColumn; cell++) {
                const solid = map.tileAt(cell)?.solid === true ? SOLID : 0;
                hasChanged ||= solid !== this._solid[cell];
                this._solid[cell] = solid;
            }
        }
        return hasChanged;
    }
}
