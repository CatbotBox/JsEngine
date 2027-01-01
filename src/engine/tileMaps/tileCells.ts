import {CHUNK_TILES} from "./tileMap";
import type {TileMap} from "./tileMap";
import type {TileKind} from "./tileSet";

const NO_VERSION = -1;

export abstract class TileCells {
    public columns = 0;
    public rows = 0;
    public left = 0;
    public top = 0;
    public tileWidth = 0;
    public tileHeight = 0;
    private _values = new Uint8Array(0);
    private _tiles: readonly TileKind[] | undefined;
    private _version = NO_VERSION;
    private _chunkVersions = new Float64Array(0);

    protected abstract valueOf(tile: TileKind | undefined): number;

    protected abstract onTileChanged(column: number, row: number): void;

    public read(map: TileMap, left: number, top: number): void {
        const {tileSet, columns, rowCount: rows} = map, tileWidth = tileSet?.tileWidthUnits ?? 0, tileHeight = tileSet?.tileHeightUnits ?? 0;
        const isResized = columns !== this.columns || rows !== this.rows || tileWidth !== this.tileWidth || tileHeight !== this.tileHeight;
        this.left = left + map.firstColumn * tileWidth;
        this.top = top + map.firstRow * tileHeight;
        this.tileWidth = tileWidth;
        this.tileHeight = tileHeight;
        if (isResized || tileSet?.tiles !== this._tiles) this.startAnew(tileSet?.tiles, columns, rows, map.chunkColumns * map.chunkRows);
        else if (map.version === this._version) return;
        this._version = map.version;
        for (let chunk = 0; chunk < this._chunkVersions.length; chunk++) {
            if (map.chunkVersion(chunk) === this._chunkVersions[chunk]) continue;
            this._chunkVersions[chunk] = map.chunkVersion(chunk);
            this.readChunk(map, chunk % map.chunkColumns * CHUNK_TILES, Math.floor(chunk / map.chunkColumns) * CHUNK_TILES);
        }
    }

    protected valueIn(column: number, row: number): number {
        return this._values[row * this.columns + column];
    }

    protected hasTile(column: number, row: number): boolean {
        return column >= 0 && row >= 0 && column < this.columns && row < this.rows;
    }

    protected startAnew(tiles: readonly TileKind[] | undefined, columns: number, rows: number, chunks: number): void {
        this._tiles = tiles;
        this.columns = columns;
        this.rows = rows;
        this._values = new Uint8Array(columns * rows);
        this._chunkVersions = new Float64Array(chunks).fill(NO_VERSION);
    }

    private readChunk(map: TileMap, firstColumn: number, firstRow: number): void {
        const endColumn = Math.min(this.columns, firstColumn + CHUNK_TILES), endRow = Math.min(this.rows, firstRow + CHUNK_TILES);
        for (let row = firstRow; row < endRow; row++) {
            for (let column = firstColumn; column < endColumn; column++) {
                const cell = row * this.columns + column, value = this.valueOf(map.tileAt(cell));
                if (value === this._values[cell]) continue;
                this._values[cell] = value;
                this.onTileChanged(column, row);
            }
        }
    }
}
