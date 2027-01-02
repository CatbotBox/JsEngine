import {describe, expect, test} from "../../engine/testing/harness";
import {FARTHEST_TILE} from "../../engine/tileMaps/tilePiece";
import {tilesInRectangle, tilesOnLine} from "../../engine/tileMaps/tileSpans";
import type {EditorTileMapInfo, EditorViewInfo} from "../editorProtocol";
import {tilePlaceAt} from "./tilePaint";

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const SIZE = 100;
const SCALE = {originLeftPx: 0, originTopPx: 0, pxPerUnitX: 1, pxPerUnitY: 1};
const POINT = {x: 75, y: 25};

function placeWith(tileWidth: number, left: number): ReturnType<typeof tilePlaceAt> {
    const map = {left, top: 0, tileWidth, tileHeight: 1} as EditorTileMapInfo;
    const info = {projection: "orthographic", worldToScreen: IDENTITY, screenWidth: SIZE, screenHeight: SIZE, camera: {position: [0, 0, 0], rotation: [0, 0, 0, 1]}} as unknown as EditorViewInfo;
    return tilePlaceAt(map, info, SCALE, POINT);
}

describe("the tile under the pointer", () => {
    test("is the one the pointer is over", () => {
        expect(placeWith(0.25, 0)).toEqual({column: 100, row: -50});
    });

    test("is never farther than a tile map reaches, whatever sizes the game names", () => {
        for (const [tileWidth, left] of [[0, 0], [1e-300, 0], [-1e-300, 0], [1, 1e300], [NaN, 0], [1, Infinity]]) {
            const place = placeWith(tileWidth, left);
            expect([tileWidth, left, Math.abs(place.column) > FARTHEST_TILE]).toEqual([tileWidth, left, false]);
            expect(tilesOnLine({column: 0, row: 0}, place).length + tilesInRectangle({column: 0, row: 0}, place).length).toBeLessThan(FARTHEST_TILE);
        }
    });
});
