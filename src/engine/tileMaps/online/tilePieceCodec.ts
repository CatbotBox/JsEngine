import {NetworkByteReader, NetworkByteWriter} from "../../network/networkBytes";
import {TILES_IN_PIECE} from "../tilePiece";

export const NO_TILE_INDEX = 0;

export const TilePieceEntry = {
    Forgotten: 0,
    Whole: 1,
    Changed: 2,
} as const;

export type TilePieceEntry = typeof TilePieceEntry[keyof typeof TilePieceEntry];

const BITS_PER_BYTE = 8;
const ONE_TILE_KIND = 1;
const MESSAGE_LABEL = "tile pieces message";
const BYTE_MASK = 0xff;

export interface IndexedTile {
    readonly index: number;
    readonly tile: number;
}

export interface TilePieceSink {
    map(mapId: number, viewing: number, tileKinds: number): void;
    forgotten(column: number, row: number): void;
    whole(column: number, row: number, tiles: Uint16Array): void;
    changed(column: number, row: number, tiles: readonly IndexedTile[]): void;
}

function bitsFor(tileKinds: number): number {
    return Math.ceil(Math.log2(tileKinds));
}

function writePlace(writer: NetworkByteWriter, entry: TilePieceEntry, column: number, row: number): void {
    writer.u8(entry);
    writer.varint(column);
    writer.varint(row);
}

export function writeForgottenPiece(writer: NetworkByteWriter, column: number, row: number): void {
    writePlace(writer, TilePieceEntry.Forgotten, column, row);
}

export function writeWholePiece(writer: NetworkByteWriter, column: number, row: number, tiles: Uint16Array): void {
    writePlace(writer, TilePieceEntry.Whole, column, row);
    const used = [...new Set(tiles)], bits = bitsFor(used.length);
    writer.varuint(used.length);
    for (const tile of used) writer.varuint(tile);
    if (used.length === ONE_TILE_KIND) return;
    const places = new Map(used.map((tile, place) => [tile, place]));
    let held = 0, heldBits = 0;
    for (const tile of tiles) {
        held |= places.get(tile)! << heldBits;
        heldBits += bits;
        while (heldBits >= BITS_PER_BYTE) {
            writer.u8(held & BYTE_MASK);
            held >>>= BITS_PER_BYTE;
            heldBits -= BITS_PER_BYTE;
        }
    }
    if (heldBits > 0) writer.u8(held);
}

export function writeChangedPiece(writer: NetworkByteWriter, column: number, row: number, tiles: readonly IndexedTile[]): void {
    writePlace(writer, TilePieceEntry.Changed, column, row);
    writer.varuint(tiles.length);
    for (const {index, tile} of tiles) {
        writer.u8(index);
        writer.varuint(tile);
    }
}

export class TilePieceReader {
    private readonly _reader = new NetworkByteReader(MESSAGE_LABEL);

    public tickOf(body: Uint8Array): number {
        this._reader.reset(body);
        return this._reader.varuint();
    }

    public read(body: Uint8Array, sink: TilePieceSink): number {
        const reader = this._reader, tick = this.tickOf(body);
        while (reader.remaining > 0) {
            sink.map(reader.varuint(), reader.varuint(), reader.varuint());
            for (let left = reader.varuint(); left > 0; left--) this.readEntry(sink);
        }
        return tick;
    }

    private readEntry(sink: TilePieceSink): void {
        const reader = this._reader, entry = reader.u8(), column = reader.varint(), row = reader.varint();
        switch (entry) {
            case TilePieceEntry.Forgotten:
                sink.forgotten(column, row);
                return;
            case TilePieceEntry.Whole:
                sink.whole(column, row, this.wholePiece());
                return;
            case TilePieceEntry.Changed:
                sink.changed(column, row, this.changedTiles());
                return;
            default:
                throw reader.malformed(`holds a tile piece entry of unknown kind ${entry}`);
        }
    }

    private wholePiece(): Uint16Array {
        const reader = this._reader, kinds = reader.varuint(), tiles = new Uint16Array(TILES_IN_PIECE);
        if (kinds < ONE_TILE_KIND || kinds > TILES_IN_PIECE) throw reader.malformed(`holds a tile piece with ${kinds} kinds of tiles`);
        const used = Array.from({length: kinds}, () => reader.varuint());
        if (kinds === ONE_TILE_KIND) return tiles.fill(used[0]);
        const bits = bitsFor(kinds), mask = (1 << bits) - 1;
        let held = 0, heldBits = 0;
        for (let index = 0; index < TILES_IN_PIECE; index++) {
            while (heldBits < bits) {
                held |= reader.u8() << heldBits;
                heldBits += BITS_PER_BYTE;
            }
            const place = held & mask;
            if (place >= kinds) throw reader.malformed(`holds a tile outside the ${kinds} kinds of its piece`);
            tiles[index] = used[place];
            held >>>= bits;
            heldBits -= bits;
        }
        return tiles;
    }

    private changedTiles(): IndexedTile[] {
        const reader = this._reader, count = reader.varuint();
        if (count > TILES_IN_PIECE) throw reader.malformed(`holds ${count} changed tiles in one piece`);
        return Array.from({length: count}, () => ({index: reader.u8(), tile: reader.varuint()}));
    }
}
