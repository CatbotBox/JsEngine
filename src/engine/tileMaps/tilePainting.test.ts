import {SpriteImage} from "../rendering/2d/spriteImage";
import {describe, expect, test} from "../testing/harness";
import {tileRows} from "../testing/tileRows";
import {tileArea} from "./tileArea";
import {tileKindsOfPicture} from "./tileKindsOfPicture";
import {TileMap} from "./tileMap";
import {paintTiles, tilesPutBack} from "./tilePainting";
import {tileMapBounds} from "./tileRectangle";
import {connectedTiles, tilesInRectangle, tilesOnLine} from "./tileSpans";
import type {TileSpan} from "./tileSpans";
import {TileSet} from "./tileSet";

const MANY_ROWS = 250_000;

function mapOf(...rows: string[]): TileMap {
    return Object.assign(new TileMap(), {areas: [tileArea(rows)], tileSet: new TileSet()});
}

function placesOf(spans: readonly TileSpan[]): string[] {
    return spans.flatMap(({column, row, length}) => Array.from({length}, (_, index) => `${column + index},${row}`)).sort();
}

describe("paintTiles", () => {
    test("painting replaces tiles, and putting them back gives the same map, unknown letters included", () => {
        const map = mapOf("#?#"), {replaced} = paintTiles(map, [{column: 0, row: 0, length: 3, letter: "x"}, {column: 1, row: 0, length: 1, letter: "y"}]);
        expect(tileRows(map, 3, 1)).toEqual(["xyx"]);
        paintTiles(map, tilesPutBack(replaced));
        expect(map.areas).toEqual(mapOf("#?#").areas);
    });

    test("painting what is already there replaces nothing", () => {
        expect(paintTiles(mapOf("##"), [{column: 0, row: 0, length: 2, letter: "#"}]).replaced).toEqual([]);
    });

    test("painting far past any edge moves no other tile, and putting back leaves nothing of it", () => {
        const map = mapOf("ab", "cd"), {replaced} = paintTiles(map, [{column: -5000, row: -40, length: 3, letter: "x"}, {column: 70_000, row: 2, length: 20, letter: "y"}]);
        expect([tileRows(map, 2, 2), tileRows(map, 3, 1, -5000, -40), map.pieceCount]).toEqual([["ab", "cd"], ["xxx"], 4]);
        paintTiles(map, tilesPutBack(replaced));
        expect([map.areas, map.extent]).toEqual([mapOf("ab", "cd").areas, mapOf("ab", "cd").extent]);
    });

    test("putting back leaves alone what was painted over since", () => {
        const map = mapOf(), {replaced} = paintTiles(map, [{column: 0, row: 0, length: 6, letter: "x"}]);
        paintTiles(map, [{column: 1, row: 0, length: 1, letter: "o"}, {column: 4, row: 0, length: 1, letter: "o"}]);
        paintTiles(map, tilesPutBack(replaced));
        expect(tileRows(map, 6, 1)).toEqual([".o..o."]);
    });

    test("the eraser makes no pieces, and a tile put over one that isn't there changes nothing", () => {
        const map = mapOf("##");
        paintTiles(map, [{column: -300, row: 0, length: 900, letter: "."}, {column: 500, row: 0, length: 1, letter: "x", over: "#"}]);
        expect([map.pieceCount, map.areas]).toEqual([1, []]);
    });

    test("a stroke that would replace too many separate pieces changes nothing", () => {
        const map = mapOf("a.a.a"), runs = [{column: -2, row: 1, length: 1, letter: "x"}, {column: 0, row: 0, length: 5, letter: "x"}];
        expect(paintTiles(map, runs, 5)).toEqual({replaced: [], isRefused: true});
        expect(map.areas).toEqual(mapOf("a.a.a").areas);
        expect(paintTiles(map, runs, 6).replaced.length).toBe(6);
    });

    test("nothing is painted beyond the end of the world", () => {
        const map = mapOf();
        paintTiles(map, [{column: 2 ** 20 - 2, row: 0, length: 2 ** 40, letter: "x"}, {column: 0, row: 2 ** 40, length: 3, letter: "x"}]);
        expect(map.areas).toEqual([tileArea(["xx"], 2 ** 20 - 2, 0)]);
    });
});

describe("a map with very many rows", () => {
    test("can be loaded, painted and filled", () => {
        const map = Object.assign(new TileMap(), {areas: [tileArea(Array.from({length: MANY_ROWS}, () => "#o#o"))]}), {spans} = connectedTiles(map, {column: 1, row: 0});
        expect([map.extent.columns, map.extent.rows, spans.length]).toEqual([4, MANY_ROWS, MANY_ROWS]);
        expect(paintTiles(map, spans.map(span => ({...span, letter: "x"}))).replaced.length).toBe(MANY_ROWS);
        expect(tileRows(map, 4, 1, 0, MANY_ROWS - 1)).toEqual(["#x#o"]);
    });
});

describe("tileMapBounds", () => {
    test("go round the tiles and leave out the empty places beside them", () => {
        expect(tileMapBounds(mapOf("...", ".#.", "..#"), 10, 20)).toEqual({xMin: 11, yMin: 21, xMax: 13, yMax: 23});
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
        const map = Object.assign(new TileMap(), {areas: [tileArea(["oo#o", "#o#o", "ooo#", "##oo"], -1, 5)]});
        expect(placesOf(connectedTiles(map, {column: -1, row: 5}).spans)).toEqual(["-1,5", "-1,7", "0,5", "0,6", "0,7", "1,7", "1,8", "2,8"].sort());
        expect(connectedTiles(map, {column: 3, row: 5}).spans).toEqual([]);
    });
});

describe("filling empty ground", () => {
    test("stays within the tiles' outer bounds, and gives up on more tiles than asked for", () => {
        const map = mapOf("#..", "...", "..#");
        expect(placesOf(connectedTiles(map, {column: 1, row: 1}).spans).length).toBe(7);
        expect([connectedTiles(map, {column: 9, row: 1}).spans, connectedTiles(map, {column: 1, row: 1}, 6)]).toEqual([[], {letter: ".", spans: [], isTooLarge: true}]);
    });
});

describe("tileKindsOfPicture", () => {
    test("every cell with a pixel becomes a tile with its own letter and name", () => {
        const pixels = new Uint8Array(4 * 2 * 4);
        pixels[3] = pixels[(4 + 3) * 4 + 3] = 255;
        expect(tileKindsOfPicture(SpriteImage.fromPixels(4, 2, pixels), 1, 1).map(({letter, name, cell}) => [letter, name, cell])).toEqual([["A", "tile 1", 0], ["B", "tile 2", 7]]);
    });
});
