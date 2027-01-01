import {describe, expect, test} from "../testing/harness";
import {tileRows} from "../testing/tileRows";
import {NO_CELL, TileMap} from "./tileMap";
import {tileArea} from "./tileArea";
import {PIECE_TILES} from "./tilePiece";
import {TileKind, TileSet} from "./tileSet";

function kind(letter: string, name: string): TileKind {
    return Object.assign(new TileKind(), {letter, name});
}

function mapOf(rows: string[]): TileMap {
    const tileSet = Object.assign(new TileSet(), {tiles: [kind("#", "rock"), kind("c", "crate"), kind("r", "rubble")]});
    return Object.assign(new TileMap(), {tileSet, areas: [tileArea(rows)]});
}

describe("TileMap", () => {
    test("a tile is found where it lies in the world, and nothing outside the map or on an empty cell", () => {
        const map = Object.assign(mapOf(["##.", "#c"]), {leftUnits: 10, topUnits: -4});
        expect(["rock", "crate"]).toEqual([map.tileAt(map.cellAt(10, -4))?.name, map.tileAt(map.cellAt(11.9, -2.1))?.name]);
        expect([map.tileAt(map.cellAt(12.5, -3.5)), map.tileAt(map.cellAt(9.9, -4)), map.tileAt(map.cellAt(13, -4)), map.tileAt(NO_CELL)]).toEqual([undefined, undefined, undefined, undefined]);
    });

    test("a letter outside the basic characters takes one cell like any other", () => {
        const map = mapOf(["#🌲#", "c", "##"]);
        map.tileSet!.tiles.push(kind("🌲", "tree"));
        expect([map.extent.columns, map.extent.rows, map.tileAt(map.cellIn(1, 0))?.name, map.tileAt(map.cellIn(0, 1))?.name]).toEqual([3, 3, "tree", "crate"]);
    });

    test("many tiles change at once, and applying what they were before gives the old map back", () => {
        const rows = ["#c#", "...", "ccc"], map = mapOf(rows);
        const before = map.change([{cell: map.cellIn(1, 0), tile: "rubble"}, {cell: map.cellIn(1, 1), tile: "rock"}, {cell: map.cellIn(1, 1), tile: "crate"}, {cell: map.cellIn(2, 2), tile: undefined}]);
        expect(tileRows(map, 3, 3)).toEqual(["#r#", ".c.", "cc."]);
        map.change(before);
        expect(tileRows(map, 3, 3)).toEqual(rows);
        expect(() => map.setTile(map.cellIn(0, 0), "lava")).toThrow('no tile "lava"');
        expect(tileRows(map, 3, 3)).toEqual(rows);
    });

    test("a change touches only the pictures of its own piece, and of the next one at an edge", () => {
        const side = 3 * PIECE_TILES, map = mapOf(Array.from({length: side}, () => "#".repeat(side)));
        const touchedBy = (column: number, row: number): number[] => {
            const pieces = [...map.pieces], versions = pieces.map(({version}) => version);
            map.setTile(map.cellIn(column, row), "crate");
            return pieces.flatMap(({version, column: x, row: y}, index) => version === versions[index] ? [] : [y * 3 + x]);
        };
        expect([touchedBy(PIECE_TILES + 5, PIECE_TILES + 5), touchedBy(PIECE_TILES, PIECE_TILES + 5)]).toEqual([[4], [3, 4]]);
    });

    test("tiles far apart are saved in an area for each, trimmed to their tiles, and read back at the same places", () => {
        const map = mapOf([".#c", ".#."]);
        map.setTile(map.cellIn(-1, 5), "rubble");
        map.setTile(map.cellIn(100_000, -70_000), "rock");
        const {areas} = map, copy = Object.assign(new TileMap(), {areas: structuredClone(areas)});
        expect(areas.map(({column, row, rows}) => [column, row, rows])).toEqual([[100_000, -70_000, ["#"]], [-1, 5, ["r"]], [1, 0, ["#c", "#"]]]);
        expect([map.pieceCount, copy.areas, copy.extent]).toEqual([3, areas, map.extent]);
    });

    test("erasing the last tiles of a part leaves nothing of it in the file, and a place outside the world holds no tile", () => {
        const map = mapOf(["#"]);
        map.setTile(map.cellIn(600, 0), "rock");
        map.setTile(map.cellIn(600, 0), undefined);
        map.setTile(map.cellIn(2 ** 30, 0), "rock");
        expect([map.areas.length, map.extent.columns, map.cellIn(2 ** 30, 0)]).toEqual([1, 1, NO_CELL]);
    });
});
