import type {TileMap} from "./tileMap";
import {cellOf, PIECE_TILES, pieceAlong} from "./tilePiece";
import type {TilePiece} from "./tilePiece";
import type {TileKind} from "./tileSet";

const NO_VERSION = -1;

class PieceValues {
    public version = NO_VERSION;
    public readonly values = new Uint8Array(PIECE_TILES * PIECE_TILES);

    public constructor(public readonly key: number, valueOfNoTile: number) {
        this.values.fill(valueOfNoTile);
    }
}

export abstract class TileCells {
    public columns = 0;
    public rows = 0;
    public left = 0;
    public top = 0;
    public tileWidth = 0;
    public tileHeight = 0;
    protected firstColumn = 0;
    protected firstRow = 0;
    private _tiles: readonly TileKind[] | undefined;
    private _version = NO_VERSION;
    private _replacedVersion = NO_VERSION;
    private _pieces = new Map<number, PieceValues>();
    private _latest: PieceValues | undefined;

    protected abstract valueOf(tile: TileKind | undefined): number;

    protected abstract onTileChanged(column: number, row: number): void;

    public read(map: TileMap, left: number, top: number): void {
        const {tileSet, extent} = map;
        this.tileWidth = tileSet?.tileWidthUnits ?? 0;
        this.tileHeight = tileSet?.tileHeightUnits ?? 0;
        this.firstColumn = extent.firstColumn;
        this.firstRow = extent.firstRow;
        this.columns = extent.columns;
        this.rows = extent.rows;
        this.left = left + extent.firstColumn * this.tileWidth;
        this.top = top + extent.firstRow * this.tileHeight;
        if (tileSet?.tiles !== this._tiles || map.replacedVersion !== this._replacedVersion) this.startAnew(tileSet?.tiles);
        else if (map.version === this._version) return;
        this._version = map.version;
        this._replacedVersion = map.replacedVersion;
        for (const piece of map.pieces) {
            const key = cellOf(piece.column, piece.row);
            let known = this._pieces.get(key);
            if (known?.version === piece.version) continue;
            if (known === undefined) this._pieces.set(key, known = new PieceValues(key, this.valueOf(undefined)));
            known.version = piece.version;
            this.readPiece(map, piece, known.values);
        }
    }

    protected valueIn(column: number, row: number): number {
        const x = column + this.firstColumn, y = row + this.firstRow, pieceColumn = pieceAlong(x), pieceRow = pieceAlong(y), key = cellOf(pieceColumn, pieceRow);
        if (this._latest?.key !== key) this._latest = this._pieces.get(key);
        return this._latest === undefined ? this.valueOf(undefined) : this._latest.values[(y - pieceRow * PIECE_TILES) * PIECE_TILES + x - pieceColumn * PIECE_TILES];
    }

    protected hasTile(column: number, row: number): boolean {
        return column >= 0 && row >= 0 && column < this.columns && row < this.rows;
    }

    protected startAnew(tiles: readonly TileKind[] | undefined): void {
        this._tiles = tiles;
        this._pieces = new Map();
        this._latest = undefined;
    }

    private readPiece(map: TileMap, {column: pieceColumn, row: pieceRow}: TilePiece, values: Uint8Array): void {
        for (let index = 0; index < values.length; index++) {
            const column = pieceColumn * PIECE_TILES + index % PIECE_TILES, row = pieceRow * PIECE_TILES + Math.floor(index / PIECE_TILES), value = this.valueOf(map.tileIn(column, row));
            if (value === values[index]) continue;
            values[index] = value;
            this.onTileChanged(column - this.firstColumn, row - this.firstRow);
        }
    }
}
