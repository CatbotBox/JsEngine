import {describe, expect, test} from "../testing/harness";
import {tileArea} from "./tileArea";
import {TileMap} from "./tileMap";
import {EMPTY_LETTERS, PIECE_TILES} from "./tilePiece";
import {TilePieceWatch} from "./tilePieceWatch";
import type {ChangedTilePiece} from "./tilePieceWatch";
import {TileKind, TileSet} from "./tileSet";

function mapOf(rows: string[]): TileMap {
    const tileSet = Object.assign(new TileSet(), {tiles: [Object.assign(new TileKind(), {letter: "#", name: "rock"}), Object.assign(new TileKind(), {letter: "r", name: "rubble"})]});
    return Object.assign(new TileMap(), {tileSet, areas: [tileArea(rows)]});
}

function summaryOf(changed: readonly ChangedTilePiece[]): unknown[] {
    return changed.map(({column, row, tiles}) => [column, row, tiles.map(({index, letter}) => `${index}${letter}`).join(" ")]);
}

describe("TilePieceWatch", () => {
    test("tells each changed piece once, with only the tiles that are different now", () => {
        const map = mapOf(["##", "##"]), watch = new TilePieceWatch(map);
        expect(watch.takeChanged()).toEqual([]);
        map.setTile(map.cellIn(1, 0), "rubble");
        map.setTile(map.cellIn(0, 1), undefined);
        map.setTile(map.cellIn(0, 0), "rubble");
        map.setTile(map.cellIn(0, 0), "rock");
        map.setTile(map.cellIn(-1, 0), "rock");
        expect(summaryOf(watch.takeChanged())).toEqual([[0, 0, "1r 16."], [-1, 0, "15#"]]);
        expect(watch.takeChanged()).toEqual([]);
    });

    test("a piece that is taken away is told as empty, and the letters can be put into another map", () => {
        const map = mapOf(["#r"]), watch = new TilePieceWatch(map), other = mapOf([]);
        map.setTile(map.cellIn(PIECE_TILES, 0), "rubble");
        for (const {column, row, letters} of watch.takeChanged()) other.putPiece(column, row, letters);
        expect([other.tileIn(PIECE_TILES, 0)?.name, other.pieceCount]).toEqual(["rubble", 1]);
        map.removePiece(0, 0);
        const [gone] = watch.takeChanged();
        expect([gone.column, gone.row, gone.letters.join("") === EMPTY_LETTERS.join(""), gone.tiles.length]).toEqual([0, 0, true, 2]);
    });
});
