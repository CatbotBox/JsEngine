import {NetworkByteWriter} from "../../network/networkBytes";
import type {TileMap} from "../tileMap";
import {cellOf, EMPTY_LETTER, TILES_IN_PIECE} from "../tilePiece";
import {TilePieceWatch} from "../tilePieceWatch";
import type {ChangedTilePiece} from "../tilePieceWatch";
import type {TileSet} from "../tileSet";
import {NO_TILE_INDEX, writeChangedPiece, writeWholePiece} from "./tilePieceCodec";

export interface SharedPieceChange {
    readonly column: number;
    readonly row: number;
    readonly key: number;
    readonly bytes: Uint8Array;
}

export class ServerTilePieces {
    public changes: readonly SharedPieceChange[] = [];
    private readonly _watch: TilePieceWatch;
    private readonly _whole = new Map<number, Uint8Array>();
    private readonly _writer = new NetworkByteWriter();
    private _tileSet: TileSet | undefined;
    private _indexOfLetter = new Map<string, number>();

    public constructor(private readonly _map: TileMap) {
        this._watch = new TilePieceWatch(_map);
    }

    public get tileKinds(): number {
        return this._map.tileSet?.tiles.length ?? 0;
    }

    public takeChanges(): void {
        this.useTileSet();
        this.changes = this._watch.takeChanged().map(changed => this.shared(changed));
    }

    public wholePiece(column: number, row: number): Uint8Array {
        const key = cellOf(column, row);
        let bytes = this._whole.get(key);
        if (bytes === undefined) this._whole.set(key, bytes = this.encodedWhole(column, row, this._map.pieceIn(column, row)?.letters));
        return bytes;
    }

    private useTileSet(): void {
        const {tileSet} = this._map;
        if (tileSet === this._tileSet) return;
        this._tileSet = tileSet;
        this._whole.clear();
        this._indexOfLetter = new Map(tileSet?.tiles.map(({letter}, place) => [letter, place + 1]));
    }

    private tileOf(letter: string): number {
        return letter === EMPTY_LETTER ? NO_TILE_INDEX : this._indexOfLetter.get(letter) ?? NO_TILE_INDEX;
    }

    private shared({column, row, letters, tiles}: ChangedTilePiece): SharedPieceChange {
        const key = cellOf(column, row), whole = this.encodedWhole(column, row, letters);
        this._whole.set(key, whole);
        this._writer.reset();
        writeChangedPiece(this._writer, column, row, tiles.map(({index, letter}) => ({index, tile: this.tileOf(letter)})));
        return {column, row, key, bytes: this._writer.length < whole.length ? this._writer.bytes().slice() : whole};
    }

    private encodedWhole(column: number, row: number, lettersOrNone: readonly string[] | undefined): Uint8Array {
        const tiles = new Uint16Array(TILES_IN_PIECE);
        if (lettersOrNone !== undefined) for (let index = 0; index < TILES_IN_PIECE; index++) tiles[index] = this.tileOf(lettersOrNone[index]);
        this._writer.reset();
        writeWholePiece(this._writer, column, row, tiles);
        return this._writer.bytes().slice();
    }
}
