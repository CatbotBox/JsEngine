import {describe, expect, test} from "../testing/harness";
import {CHUNK_TILES, NO_CELL, TileMap} from "./tileMap";
import {TileKind, TileSet} from "./tileSet";

function kind(letter: string, name: string): TileKind {
    return Object.assign(new TileKind(), {letter, name});
}

function mapOf(rows: string[]): TileMap {
    const tileSet = Object.assign(new TileSet(), {tiles: [kind("#", "rock"), kind("c", "crate"), kind("r", "rubble")]});
    return Object.assign(new TileMap(), {tileSet, rows});
}

describe("TileMap", () => {
    test("a tile is found where it lies in the world, and nothing outside the map or on an empty cell", () => {
        const map = Object.assign(mapOf(["##.", "#c"]), {leftUnits: 10, topUnits: -4});
        expect(["rock", "crate"]).toEqual([map.tileAt(map.cellAt(10, -4))?.name, map.tileAt(map.cellAt(11.9, -2.1))?.name]);
        expect([map.tileAt(map.cellAt(12.5, -3.5)), map.cellAt(9.9, -4), map.cellAt(13, -4), map.tileAt(NO_CELL)]).toEqual([undefined, NO_CELL, NO_CELL, undefined]);
    });

    test("a letter outside the basic characters takes one cell like any other", () => {
        const map = mapOf(["#🌲#", "c", "##"]);
        map.tileSet!.tiles.push(kind("🌲", "tree"));
        expect([map.columns, map.rowCount, map.tileAt(map.cellIn(1, 0))?.name, map.tileAt(map.cellIn(0, 1))?.name]).toEqual([3, 3, "tree", "crate"]);
    });

    test("many tiles change at once, and applying what they were before gives the old map back", () => {
        const rows = ["#c#", "...", "ccc"], map = mapOf(rows);
        const before = map.change([{cell: 1, tile: "rubble"}, {cell: 4, tile: "rock"}, {cell: 4, tile: "crate"}, {cell: 8, tile: undefined}]);
        expect(map.rows).toEqual(["#r#", ".c.", "cc."]);
        map.change(before);
        expect(map.rows).toEqual(rows);
        expect(() => map.setTile(0, "lava")).toThrow('no tile "lava"');
        expect(map.rows).toEqual(rows);
    });

    test("a change touches only the pictures of its own piece, and of the next one at an edge", () => {
        const side = 3 * CHUNK_TILES, map = mapOf(Array.from({length: side}, () => "#".repeat(side)));
        const touchedBy = (column: number, row: number): number[] => {
            const versions = Array.from({length: 9}, (_, chunk) => map.chunkVersion(chunk));
            map.setTile(map.cellIn(column, row), "crate");
            return versions.flatMap((version, chunk) => map.chunkVersion(chunk) === version ? [] : [chunk]);
        };
        expect([touchedBy(CHUNK_TILES + 5, CHUNK_TILES + 5), touchedBy(CHUNK_TILES, CHUNK_TILES + 5)]).toEqual([[4], [3, 4]]);
    });
});
