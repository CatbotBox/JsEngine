import {NetworkByteWriter} from "../../network/networkBytes";
import {describe, expect, test} from "../../testing/harness";
import {Dice} from "../../testing/dice";
import {TILES_IN_PIECE} from "../tilePiece";
import {TilePieceReader, writeChangedPiece, writeForgottenPiece, writeWholePiece} from "./tilePieceCodec";
import type {TilePieceSink} from "./tilePieceCodec";

const TICK = 70_000;
const MAP_ID = 3;
const VIEWING = 12;
const TILE_KINDS = 400;
const SEED = 5;
const KIND_COUNTS = [1, 2, 3, 4, 5, 9, 17, 100, 256];

function bodyOf(entries: number, write: (writer: NetworkByteWriter) => void): Uint8Array {
    const writer = new NetworkByteWriter();
    for (const value of [TICK, MAP_ID, VIEWING, TILE_KINDS, entries]) writer.varuint(value);
    write(writer);
    return writer.bytes().slice();
}

function readAll(body: Uint8Array): unknown[] {
    const seen: unknown[] = [], sink: TilePieceSink = {
        map: (...values) => seen.push(values),
        forgotten: (...values) => seen.push(values),
        whole: (column, row, tiles) => seen.push([column, row, [...tiles]]),
        changed: (...values) => seen.push(values),
    };
    seen.push(new TilePieceReader().read(body, sink));
    return seen;
}

describe("tile pieces on the wire", () => {
    for (const kinds of KIND_COUNTS) test(`a piece of ${kinds} kinds of tiles arrives as it was`, () => {
        const dice = new Dice(SEED), used = Array.from({length: kinds}, (_, place) => place * 3 % TILE_KINDS);
        const tiles = Uint16Array.from({length: TILES_IN_PIECE}, (_, index) => index < kinds ? used[index] : dice.pick(used));
        expect(readAll(bodyOf(1, writer => writeWholePiece(writer, -7, 900, tiles)))).toEqual([[MAP_ID, VIEWING, TILE_KINDS], [-7, 900, [...tiles]], TICK]);
    });

    test("a piece of one kind takes a few bytes, and one of four kinds a quarter of a byte for each tile", () => {
        const bytes = (kinds: number): number => bodyOf(1, writer => writeWholePiece(writer, 1, 1, Uint16Array.from({length: TILES_IN_PIECE}, (_, index) => index % kinds))).length - bodyOf(1, () => undefined).length;
        expect([bytes(1), bytes(4)]).toEqual([5, 8 + TILES_IN_PIECE / 4]);
    });

    test("changes and forgotten pieces arrive, and a message that is cut off or nonsense is refused", () => {
        const body = bodyOf(2, writer => {
            writeChangedPiece(writer, 2, -3, [{index: 255, tile: 300}, {index: 0, tile: 0}]);
            writeForgottenPiece(writer, -1, 4);
        });
        expect(readAll(body)).toEqual([[MAP_ID, VIEWING, TILE_KINDS], [2, -3, [{index: 255, tile: 300}, {index: 0, tile: 0}]], [-1, 4], TICK]);
        for (let length = body.length - 1; length > bodyOf(0, () => undefined).length; length--) expect(() => readAll(body.subarray(0, length))).toThrow("tile pieces message");
        expect(() => readAll(bodyOf(1, writer => writer.append(new Uint8Array([9, 0, 0]))))).toThrow("unknown kind 9");
    });
});
