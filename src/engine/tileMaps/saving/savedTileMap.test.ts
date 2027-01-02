import {SavedRecords} from "../../savedWorlds/savedRecords";
import {SavedWorld} from "../../savedWorlds/savedWorld";
import {HandClock, ScriptedStore} from "../../savedWorlds/savedWorldTestRig";
import {savedWorldFormat} from "../../savedWorlds/savedWorldFormat";
import {capturedConsole} from "../../testing/consoleCapture";
import {describe, expect, test} from "../../testing/harness";
import {tileRows} from "../../testing/tileRows";
import {tileArea} from "../tileArea";
import {TileMap} from "../tileMap";
import {PIECE_TILES} from "../tilePiece";
import {TileKind, TileSet} from "../tileSet";
import {SAVED_TILE_PIECES, SavedTileMap, TILE_COLLECTIONS} from "./savedTileMap";

const FORMAT = savedWorldFormat({game: "tiles", collections: TILE_COLLECTIONS});
const PIECES_ACROSS = 4;
const COLUMNS = PIECES_ACROSS * PIECE_TILES;
const KINDS = [["#", "rock"], ["_", "floor"], ["T", "tree"]] as const;

type Edit = readonly [column: number, row: number, letter: string];

function shippedRows(letterAt: (column: number, row: number) => string): string[] {
    return Array.from({length: PIECE_TILES}, (_, row) => Array.from({length: COLUMNS}, (_, column) => letterAt(column, row)).join(""));
}

const CAVE = shippedRows((column, row) => column % 5 === 2 || row === 3 ? "_" : "#");
const FOREST = shippedRows((column, row) => column % 3 === 1 || row === 7 ? "T" : "_");

function edited(rows: readonly string[], ...edits: readonly Edit[]): string[] {
    const letters = rows.map(text => [...text]);
    for (const [column, row, letter] of edits) letters[row][column] = letter;
    return letters.map(row => row.join(""));
}

function mapOf(rows: readonly string[], kinds: readonly (readonly [string, string])[] = KINDS): TileMap {
    const map = new TileMap();
    map.tileSet = Object.assign(new TileSet(), {tiles: kinds.map(([letter, name]) => Object.assign(new TileKind(), {letter, name}))});
    map.areas = [tileArea([...rows], 0, 0)];
    return map;
}

interface Session {
    readonly map: TileMap;
    readonly tiles: SavedTileMap;
    readonly saved: SavedWorld;
    readonly store: ScriptedStore;
    readonly warnings: readonly string[];
    end(): Promise<void>;
}

async function session(store: ScriptedStore, map: TileMap): Promise<Session> {
    const {records} = await store.load(FORMAT), clock = new HandClock(), saved = new SavedWorld(FORMAT, new SavedRecords(FORMAT, records), store, clock);
    let tiles!: SavedTileMap;
    const {warnings} = await capturedConsole(() => {
        tiles = new SavedTileMap(saved, map, "cave");
    });
    return {map, tiles, saved, store, warnings, end: async () => {
        tiles.saveChanges();
        await clock.pass(1);
    }};
}

async function playedOn(store: ScriptedStore, rows: readonly string[], ...edits: readonly Edit[]): Promise<Session> {
    const played = await session(store, mapOf(rows));
    for (const [column, row, letter] of edits) played.map.putRun(column, row, 1, letter);
    await played.end();
    return played;
}

describe("SavedTileMap", () => {
    test("keeps what differs from the shipped map, one record for each piece, and puts it back", async () => {
        const store = new ScriptedStore(), played = await playedOn(store, CAVE, [0, 0, "_"], [1, 0, "_"], [20, 5, "."], [COLUMNS + 3, 2, "T"]);
        expect(played.saved.keys(SAVED_TILE_PIECES)).toEqual(["cave/0/0", "cave/1/0", "cave/4/0"]);
        expect(played.saved.get(SAVED_TILE_PIECES, "cave/0/0")).toEqual(new Map([["floor", [0, 1]]]));
        const next = await session(store, mapOf(CAVE));
        expect(tileRows(next.map, COLUMNS + PIECE_TILES, PIECE_TILES)).toEqual(tileRows(played.map, COLUMNS + PIECE_TILES, PIECE_TILES));
        expect([next.tiles.edition, next.warnings]).toEqual([1, []]);
    });

    test("a tile that is as it was shipped needs no record any more", async () => {
        const store = new ScriptedStore();
        await playedOn(store, CAVE, [0, 0, "_"]);
        const next = await playedOn(store, CAVE, [0, 0, "#"]);
        expect(next.saved.keys(SAVED_TILE_PIECES)).toEqual([]);
        const batches = store.batches.length;
        await next.end();
        expect(store.batches.length).toBe(batches);
    });

    test("when the shipped map changes in places, only the changes in those pieces are dropped", async () => {
        const store = new ScriptedStore();
        await playedOn(store, CAVE, [0, 0, "_"], [20, 0, "T"]);
        const newer = edited(CAVE, [25, 10, "T"]), next = await session(store, mapOf(newer));
        expect(tileRows(next.map, COLUMNS, PIECE_TILES)).toEqual(edited(newer, [0, 0, "_"]));
        expect([next.tiles.edition, next.warnings]).toEqual([1, [`The map "cave" comes with changes: what players had changed in 1 of its pieces is dropped.`]]);
        await next.end();
        expect((await session(store, mapOf(newer))).warnings).toEqual([]);
    });

    test("on another map nothing of the old one is put back, and the edition says so", async () => {
        const store = new ScriptedStore();
        await playedOn(store, CAVE, [0, 0, "_"], [20, 0, "T"]);
        const next = await session(store, mapOf(FOREST));
        expect(tileRows(next.map, COLUMNS, PIECE_TILES)).toEqual(FOREST);
        expect([next.tiles.edition, next.saved.keys(SAVED_TILE_PIECES), next.warnings.length]).toEqual([2, [], 1]);
        await next.end();
        expect((await session(store, mapOf(FOREST))).tiles.edition).toBe(2);
    });

    test("letters may change as long as the tiles have the same names", async () => {
        const store = new ScriptedStore();
        await playedOn(store, CAVE, [0, 0, "_"]);
        const renamed = CAVE.map(row => row.replaceAll("#", "R").replaceAll("_", "f")), next = await session(store, mapOf(renamed, [["R", "rock"], ["f", "floor"], ["T", "tree"]]));
        expect(next.map.tileIn(0, 0)?.name).toBe("floor");
        expect(next.warnings).toEqual([]);
    });
});
