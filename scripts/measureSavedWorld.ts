import {mkdtempSync, rmSync, statSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {SAVED_COUNT, SAVED_NUMBER, SAVED_TEXT, savedMap, savedRecord} from "../src/engine/saveData";
import {savedCollection, savedWorldFormat} from "../src/engine/savedWorlds";
import {SavedRecords} from "../src/engine/savedWorlds/savedRecords";
import {SavedWorld} from "../src/engine/savedWorlds/savedWorld";
import {Dice} from "../src/engine/testing/dice";
import {SqliteSavedWorldStore} from "../src/hosts/server";

const SEED = 20270102;
const PLAYERS = 200;
const KNOWN_PLAYERS = 5000;
const MAP_TILES = 400;
const PIECE_TILES = 16;
const PIECES = MAP_TILES / PIECE_TILES;
const TILE_CHANGES_PER_SECOND = 500;
const TICKS_PER_SECOND = 60;
const SECONDS = 60;
const ITEM_KINDS = 20;
const LETTERS = ".#oirg";
const KILOBYTE = 1024;
const LOADS = 5;
const MS_DECIMALS = 3;

const OWNED = savedCollection("players", savedRecord({x: SAVED_NUMBER, y: SAVED_NUMBER, bag: savedMap(SAVED_COUNT)}));
const TILES = savedCollection("tiles", SAVED_TEXT);
const FORMAT = savedWorldFormat({game: "measured", collections: [OWNED, TILES]});

interface Player {
    x: number;
    y: number;
    readonly bag: Map<string, number>;
}

function summary(name: string, times: readonly number[]): string {
    const sorted = [...times].sort((a, b) => a - b), mean = times.reduce((sum, ms) => sum + ms, 0) / times.length;
    return `${name}: mean ${mean.toFixed(MS_DECIMALS)} ms, p95 ${sorted[Math.floor(sorted.length * 0.95)].toFixed(MS_DECIMALS)} ms, worst ${sorted.at(-1)!.toFixed(MS_DECIMALS)} ms (${times.length} times)`;
}

async function openedIn(folder: string): Promise<{readonly saved: SavedWorld, readonly tick: () => void, readonly loadMs: number}> {
    const startedMs = performance.now(), store = new SqliteSavedWorldStore(folder), {records} = await store.load(FORMAT), known = new SavedRecords(FORMAT, records), loadMs = performance.now() - startedMs;
    let tick = (): void => undefined;
    const saved = new SavedWorld(FORMAT, known, store, {now: () => performance.now(), every: (_, callback) => {
        tick = callback;
        return () => undefined;
    }});
    return {saved, tick: () => tick(), loadMs};
}

async function main(): Promise<void> {
    const folder = mkdtempSync(join(tmpdir(), "jsengine-measured-world-")), dice = new Dice(SEED);
    try {
        const {saved, tick} = await openedIn(folder), tiles = Array.from({length: PIECES * PIECES}, () => Array.from({length: PIECE_TILES * PIECE_TILES}, () => dice.pick([...LETTERS])));
        const players = Array.from({length: KNOWN_PLAYERS}, (): Player => ({x: dice.below(MAP_TILES), y: dice.below(MAP_TILES), bag: new Map(Array.from({length: ITEM_KINDS}, (_, kind) => [`item-${kind}`, dice.below(99)]))}));
        tiles.forEach((letters, piece) => saved.set(TILES, `${piece}`, letters.join("")));
        players.forEach((player, index) => index < PLAYERS ? saved.follow(OWNED, `player-${index}`, () => player) : saved.set(OWNED, `player-${index}`, player));
        const firstStartedMs = performance.now(), firstStatus = await saved.saveNow();
        console.log(`first save of ${PIECES * PIECES} tile pieces and ${KNOWN_PLAYERS} players: ${(performance.now() - firstStartedMs).toFixed(MS_DECIMALS)} ms, ${firstStatus.failureOrNone ?? "saved"}`);
        const setMs: number[] = [], collectMs: number[] = [], writeMs: number[] = [];
        for (let second = 0; second < SECONDS; second++) {
            for (let tickIndex = 0; tickIndex < TICKS_PER_SECOND; tickIndex++) {
                for (const player of players.slice(0, PLAYERS)) player.x += dice.signedUpTo(1) / 7;
                const startedMs = performance.now();
                for (let change = 0; change < TILE_CHANGES_PER_SECOND / TICKS_PER_SECOND; change++) {
                    const piece = dice.below(tiles.length);
                    tiles[piece][dice.below(PIECE_TILES * PIECE_TILES)] = dice.pick([...LETTERS]);
                    saved.set(TILES, `${piece}`, tiles[piece].join(""));
                }
                setMs.push(performance.now() - startedMs);
            }
            const startedMs = performance.now();
            tick();
            collectMs.push(performance.now() - startedMs);
            await saved.saveNow();
            writeMs.push(performance.now() - startedMs);
        }
        console.log(summary("tile changes in one tick", setMs));
        console.log(summary("collecting once a second, in the game's thread", collectMs));
        console.log(summary("until the batch is on the disk, beside the game", writeMs));
        console.log(`file while running ${Math.round(statSync(join(folder, "world.sqlite")).size / KILOBYTE)} KB, log ${Math.round(statSync(join(folder, "world.sqlite-wal")).size / KILOBYTE)} KB`);
        await saved.close(LOADS * 1000);
        console.log(`file after closing ${Math.round(statSync(join(folder, "world.sqlite")).size / KILOBYTE)} KB`);
        const loadMs: number[] = [];
        for (let load = 0; load < LOADS; load++) {
            const loaded = await openedIn(folder);
            loadMs.push(loaded.loadMs);
            await loaded.saved.close(LOADS * 1000);
        }
        console.log(summary("loading, with every check", loadMs));
    } finally {
        rmSync(folder, {recursive: true, force: true});
    }
}

void main();
