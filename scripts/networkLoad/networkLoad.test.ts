import {describe, expect, test} from "../../src/engine/testing/harness";
import {Random} from "../../src/engine/math";
import {hasFeature} from "../../src/engine/platform";
import {LoadGameName} from "./loadGame";
import {agesOf} from "./loadResult";
import {runLoad} from "./loadRun";
import {isWatcherAt, LoadPlace, TOGETHER_HALF_SIZE_UNITS} from "./loadScenario";
import type {LoadScenario} from "./loadScenario";
import {Walker} from "./walker";

const TICK_SECONDS = 1 / 60;
const WALKED_TICKS = 60 * 120;
const SEED = 7;
const PLAYERS = 6;
const THINGS = 5;
const TOWN_GATE_PIPES = 9;
const CRATES_KNOWN_EVERYWHERE = 2;
const RUN_TIMEOUT_MS = 60_000;
const SMALL_SCENARIO: LoadScenario = {game: LoadGameName.Plain, players: PLAYERS, place: LoadPlace.Together, things: 0, relevancyRadiusUnits: 0, snapshotBudgetBytes: 0, snapshotsPerSecond: 20, ticksPerSecond: 60};

describe("a walking bot", () => {
    test("walks, rests, changes direction and stays in its area", () => {
        const walker = new Walker({x: 0, y: 0}, TOGETHER_HALF_SIZE_UNITS, new Random(SEED)), directions = new Set<string>();
        let standing = 0, farthest = 0;
        for (let tick = 0; tick < WALKED_TICKS; tick++) {
            const {x, y} = walker.step(TICK_SECONDS);
            directions.add(`${x} ${y}`);
            if (x === 0 && y === 0) standing++;
            farthest = Math.max(farthest, Math.abs(walker.position.x), Math.abs(walker.position.y));
        }
        expect(directions.size).toBe(9);
        expect(standing).toBeGreaterThan(WALKED_TICKS / 10);
        expect(standing).toBeLessThan(WALKED_TICKS * 9 / 10);
        expect(farthest > TOGETHER_HALF_SIZE_UNITS).toBe(false);
    });
});

describe("the watching bots", () => {
    test("are spread over the order in which bots join, so that the server serves some of them last", () => {
        const watching = Array.from({length: 12}, (_, index) => index).filter(index => isWatcherAt(index, 12, 3));
        expect(watching).toEqual([3, 7, 11]);
    });
});

describe("the age of a tick", () => {
    test("counts from when the server simulated it, also between two ticks", () => {
        const startedAtMs = new Map([[10, 1000], [11, 1020]]);
        expect(agesOf([{tick: 10, atMs: 1005}, {tick: 10.5, atMs: 1100}, {tick: 99, atMs: 2000}], startedAtMs)).toEqual([5, 90]);
    });
});

if (hasFeature("bun")) describe("a load run", () => {
    test("has every bot join a real server, walk and see the others", async () => {
        const result = await runLoad({...SMALL_SCENARIO, things: THINGS}, {botProcesses: 2, watchers: PLAYERS, joinsPerSecond: 50, measuredSeconds: 1, settleMs: 500});
        expect(result.joined).toBe(PLAYERS);
        expect(result.lost).toEqual([]);
        expect(result.seenGhosts).toBe(PLAYERS + THINGS);
        expect(result.ticksPerSecond).toBeGreaterThan(0);
        expect(result.downKbPerSecond).toBeGreaterThan(0);
        expect(result.upKbPerSecond).toBeGreaterThan(0);
        expect(result.shownP50Ms).toBeGreaterThan(result.arrivalP50Ms);
    }, RUN_TIMEOUT_MS);

    test("can give every player a bag that changes, and each of them gets their own", async () => {
        const result = await runLoad({...SMALL_SCENARIO, itemStepsPerPlayerPerSecond: 5}, {botProcesses: 2, watchers: PLAYERS, joinsPerSecond: 50, measuredSeconds: 1, settleMs: 500});
        expect([result.joined, result.lost, result.privateKbPerSecond > 0]).toEqual([PLAYERS, [], true]);
    }, RUN_TIMEOUT_MS);

    test("can let every player look into one chest that changes", async () => {
        const result = await runLoad({...SMALL_SCENARIO, sharedPlaces: 30}, {botProcesses: 2, watchers: PLAYERS, joinsPerSecond: 50, measuredSeconds: 1, settleMs: 500});
        expect([result.joined, result.lost, result.privateKbPerSecond > 0]).toEqual([PLAYERS, [], true]);
    }, RUN_TIMEOUT_MS);

    test("can run the MMO Game, where the bots find their way over the land", async () => {
        const result = await runLoad({...SMALL_SCENARIO, game: LoadGameName.Mmo}, {botProcesses: 2, watchers: PLAYERS, joinsPerSecond: 50, measuredSeconds: 1, settleMs: 500});
        expect([result.joined, result.lost, result.seenGhosts]).toEqual([PLAYERS, [], PLAYERS + TOWN_GATE_PIPES + CRATES_KNOWN_EVERYWHERE]);
    }, RUN_TIMEOUT_MS);
});
