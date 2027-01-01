import {SpriteImage} from "../rendering/2d/spriteImage";
import {describe, expect, test} from "../testing/harness";
import {tileKindsOfPicture} from "./tileKindsOfPicture";
import {TileMap} from "./tileMap";
import {MOST_TILES_GROWN_TO, paintTiles, tilesPutBack} from "./tilePainting";
import {resizeTileMap, tileMapBounds, tileRectangleOf} from "./tileRectangle";
import {connectedTiles, tilesInRectangle, tilesOnLine} from "./tileSpans";
import type {TileSpan} from "./tileSpans";
import {TileSet} from "./tileSet";

const MANY_ROWS = 250_000;

function mapOf(...rows: string[]): TileMap {
    return Object.assign(new TileMap(), {rows, tileSet: new TileSet()});
}

function placesOf(spans: readonly TileSpan[]): string[] {
    return spans.flatMap(({column, row, length}) => Array.from({length}, (_, index) => `${column + index},${row}`)).sort();
}

describe("paintTiles", () => {
    test("painting inside a map replaces tiles, and putting them back gives the same map, unknown letters included", () => {
        const map = mapOf("#?#", "..."), {replaced, sizeBefore} = paintTiles(map, [{column: 0, row: 0, length: 3, letter: "x"}, {column: 1, row: 0, length: 1, letter: "y"}]);
        expect([map.rows, sizeBefore]).toEqual([["xyx", "..."], undefined]);
        paintTiles(map, tilesPutBack(replaced));
        expect(map.rows).toEqual(["#?#", "..."]);
    });

    test("painting what is already there replaces nothing", () => {
        expect(paintTiles(mapOf("##"), [{column: 0, row: 0, length: 2, letter: "#"}]).replaced).toEqual([]);
    });

    test("painting past any edge enlarges the map without moving its tiles, and putting back makes it small again", () => {
        const map = mapOf("ab", "cd"), before = tileRectangleOf(map);
        const {replaced, sizeBefore} = paintTiles(map, [{column: -2, row: -1, length: 1, letter: "x"}, {column: 3, row: 2, length: 1, letter: "y"}]);
        expect([map.rows, tileRectangleOf(map)]).toEqual([["x.....", "..ab..", "..cd..", ".....y"], {firstColumn: -2, firstRow: -1, columns: 6, rows: 4}]);
        expect([sizeBefore, map.letterAt(map.cellIn(1, 1))]).toEqual([before, "d"]);
        paintTiles(map, tilesPutBack(replaced), {size: sizeBefore});
        expect([map.rows, tileRectangleOf(map)]).toEqual([["ab", "cd"], before]);
    });

    test("putting back leaves alone what was painted over since, and keeps the part of the map it needs", () => {
        const map = mapOf("..."), {replaced, sizeBefore} = paintTiles(map, [{column: 0, row: 0, length: 6, letter: "x"}]);
        paintTiles(map, [{column: 1, row: 0, length: 1, letter: "o"}, {column: 4, row: 0, length: 1, letter: "o"}]);
        paintTiles(map, tilesPutBack(replaced), {size: sizeBefore});
        expect(map.rows).toEqual([".o..o"]);
    });

    test("the eraser never enlarges, and neither does putting a tile over one that isn't there", () => {
        const map = mapOf("##");
        paintTiles(map, [{column: -3, row: 0, length: 9, letter: "."}, {column: 5, row: 0, length: 1, letter: "x", over: "#"}]);
        expect(map.rows).toEqual([".."]);
    });

    test("a stroke enlarges a map only up to the limit, and still paints the part inside it", () => {
        const map = mapOf("..."), {reachedLimit, sizeBefore} = paintTiles(map, [{column: 1, row: 0, length: MOST_TILES_GROWN_TO, letter: "x"}]);
        expect([reachedLimit, sizeBefore, map.rows]).toEqual([true, undefined, [".xx"]]);
        expect(paintTiles(map, [{column: 0, row: 0, length: MOST_TILES_GROWN_TO, letter: "y"}]).reachedLimit).toBe(false);
        expect(map.columns).toBe(MOST_TILES_GROWN_TO);
    });

    test("a stroke that would replace too many separate pieces changes nothing, not even the size", () => {
        const map = mapOf("a.a.a", "....."), before = tileRectangleOf(map), runs = [{column: -2, row: 1, length: 1, letter: "x"}, {column: 0, row: 0, length: 5, letter: "x"}];
        expect(paintTiles(map, runs, {mostReplaced: 5})).toEqual({replaced: [], reachedLimit: false, isRefused: true});
        expect([map.rows, tileRectangleOf(map)]).toEqual([["a.a.a", "....."], before]);
        expect(paintTiles(map, runs, {mostReplaced: 6}).replaced.length).toBe(6);
    });

    test("an empty map begins where its first tile is painted", () => {
        const map = mapOf(), {replaced, sizeBefore} = paintTiles(map, [{column: 7, row: -4, length: 2, letter: "x"}]);
        expect([map.rows, map.firstColumn, map.firstRow]).toEqual([["xx"], 7, -4]);
        paintTiles(map, tilesPutBack(replaced), {size: sizeBefore});
        expect([map.columns, map.rowCount]).toEqual([0, 0]);
    });
});

describe("a map with very many rows", () => {
    test("can be loaded, painted and filled", () => {
        const map = Object.assign(new TileMap(), {rows: Array.from({length: MANY_ROWS}, () => "#.#.")}), spans = connectedTiles(map, {column: 1, row: 0});
        expect([map.columns, map.rowCount, spans.length]).toEqual([4, MANY_ROWS, MANY_ROWS]);
        expect(paintTiles(map, spans.map(span => ({...span, letter: "x"}))).replaced.length).toBe(MANY_ROWS);
        expect(map.rows[MANY_ROWS - 1]).toBe("#x#.");
    });
});

describe("resizeTileMap", () => {
    test("tiles keep their column and row, and the bounds follow", () => {
        const map = mapOf("ab", "cd");
        resizeTileMap(map, {firstColumn: 1, firstRow: -1, columns: 2, rows: 3});
        expect(map.rows).toEqual(["..", "b.", "d."]);
        expect(tileMapBounds(map, 10, 20)).toEqual({xMin: 11, yMin: 19, xMax: 13, yMax: 22});
    });
});

describe("spans of tiles", () => {
    test("a line leaves no gaps in any direction", () => {
        for (const to of [{column: 7, row: 3}, {column: -3, row: 8}, {column: -9, row: -2}, {column: 0, row: -6}, {column: 0, row: 0}]) {
            const places = placesOf(tilesOnLine({column: 0, row: 0}, to));
            expect(places.length).toBe(Math.max(Math.abs(to.column), Math.abs(to.row)) + 1);
            expect([places.includes("0,0"), places.includes(`${to.column},${to.row}`), new Set(places).size]).toEqual([true, true, places.length]);
        }
    });

    test("a rectangle is the same from either corner", () => {
        const spans = [{column: -1, row: 2, length: 3}, {column: -1, row: 3, length: 3}];
        expect([tilesInRectangle({column: -1, row: 2}, {column: 1, row: 3}), tilesInRectangle({column: 1, row: 3}, {column: -1, row: 2})]).toEqual([spans, spans]);
    });

    test("filling reaches every connected tile with the same letter, and nothing past the edge or diagonally", () => {
        const map = Object.assign(mapOf("..#.", "#.#.", "...#", "##.."), {firstColumn: -1, firstRow: 5});
        expect(placesOf(connectedTiles(map, {column: -1, row: 5}))).toEqual(["-1,5", "-1,7", "0,5", "0,6", "0,7", "1,7", "1,8", "2,8"].sort());
        expect(connectedTiles(map, {column: 3, row: 5})).toEqual([]);
    });
});

describe("tileKindsOfPicture", () => {
    test("every cell with a pixel becomes a tile with its own letter and name", () => {
        const pixels = new Uint8Array(4 * 2 * 4);
        pixels[3] = pixels[(4 + 3) * 4 + 3] = 255;
        expect(tileKindsOfPicture(SpriteImage.fromPixels(4, 2, pixels), 1, 1).map(({letter, name, cell}) => [letter, name, cell])).toEqual([["A", "tile 1", 0], ["B", "tile 2", 7]]);
    });
});
