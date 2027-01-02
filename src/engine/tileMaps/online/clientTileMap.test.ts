import {describe, expect, test} from "../../testing/harness";
import {tileArea} from "../tileArea";
import {TileMap} from "../tileMap";
import {TILES_IN_PIECE} from "../tilePiece";
import {TileKind, TileSet} from "../tileSet";
import {ClientTileMaps} from "./clientTileMaps";

const MAP_ID = 0;
const ROCK = 1, RUBBLE = 2;
const FIRST_TICK = 10;

function shownMap(): TileMap {
    const tiles = [["#", "rock"], ["r", "rubble"]].map(([letter, name]) => Object.assign(new TileKind(), {letter, name}));
    return Object.assign(new TileMap(), {tileSet: Object.assign(new TileSet(), {tiles})});
}

function rockPiece(): {readonly maps: ClientTileMaps, readonly shown: TileMap, readonly nameAt: (column: number, row: number) => string | undefined} {
    const maps = new ClientTileMaps(), shown = shownMap();
    maps.showOn(new Map([[MAP_ID, shown]]));
    maps.withId(MAP_ID).startViewing(1);
    maps.withId(MAP_ID).receiveWhole(0, 0, new Uint16Array(TILES_IN_PIECE).fill(ROCK), FIRST_TICK);
    maps.answeredUpTo(FIRST_TICK);
    return {maps, shown, nameAt: (column, row) => shown.tileIn(column, row)?.name};
}

describe("a client's tile map", () => {
    test("shows a predicted tile at once and keeps it when the server agrees", () => {
        const {maps, nameAt} = rockPiece(), map = maps.withId(MAP_ID);
        map.predict(12, 3, 0, "r");
        expect(nameAt(3, 0)).toBe("rubble");
        maps.answeredUpTo(11);
        map.receiveChanges(0, 0, [{index: 3, tile: RUBBLE}]);
        for (const tick of [14, 17]) {
            maps.answeredUpTo(tick);
            expect([nameAt(3, 0), maps.refused]).toEqual(["rubble", []]);
        }
    });

    test("takes back a tile the server didn't change, and tells it once", () => {
        const {maps, shown, nameAt} = rockPiece();
        maps.withId(MAP_ID).predict(12, 3, 0, "r");
        maps.answeredUpTo(14);
        expect([nameAt(3, 0), maps.refused]).toEqual(["rock", []]);
        maps.answeredUpTo(14);
        expect(maps.refused).toEqual([{map: shown, column: 3, row: 0, shown: "rubble"}]);
        maps.answeredUpTo(17);
        expect(maps.refused).toEqual([]);
    });

    test("a tile that is predicted again at once isn't told as refused", () => {
        const {maps, nameAt} = rockPiece(), map = maps.withId(MAP_ID);
        map.predict(12, 3, 0, "r");
        maps.answeredUpTo(12);
        map.predict(13, 3, 0, "r");
        maps.answeredUpTo(12);
        expect([nameAt(3, 0), maps.refused]).toEqual(["rubble", []]);
    });

    test("simulating ticks again starts from the tiles as they were then", () => {
        const {maps, nameAt} = rockPiece(), map = maps.withId(MAP_ID);
        map.predict(12, 3, 0, "r");
        map.predict(13, 4, 0, "r");
        maps.dropPredictedFrom(13);
        expect([nameAt(3, 0), nameAt(4, 0)]).toEqual(["rubble", "rock"]);
    });

    test("nothing is known before its snapshot, nor after it is forgotten, and a new viewing starts empty", () => {
        const {maps, shown} = rockPiece(), map = maps.withId(MAP_ID);
        map.receiveWhole(1, 0, new Uint16Array(TILES_IN_PIECE), FIRST_TICK + 3);
        expect([map.isKnown(0, 0), map.isKnown(1, 0), map.isKnown(2, 0)]).toEqual([true, false, false]);
        map.predict(FIRST_TICK + 2, 17, 0, "r");
        maps.answeredUpTo(FIRST_TICK + 3);
        expect([map.isKnown(1, 0), shown.tileIn(17, 0)]).toEqual([true, undefined]);
        map.forget(0, 0);
        expect([map.isKnown(0, 0), shown.tileIn(0, 0)]).toEqual([false, undefined]);
        map.startViewing(2);
        expect([map.pieceCount, shown.pieceCount]).toEqual([0, 0]);
    });

    test("a map that had its own tiles gets them back after the server is gone", () => {
        const maps = new ClientTileMaps(), shown = Object.assign(shownMap(), {areas: [tileArea(["#r"])]});
        maps.showOn(new Map([[MAP_ID, shown]]));
        expect(shown.pieceCount).toBe(0);
        maps.leaveAll();
        expect([shown.tileIn(0, 0)?.name, shown.tileIn(1, 0)?.name]).toEqual(["rock", "rubble"]);
    });
});
