import {describe, expect, test} from "../testing/harness";
import {makeEntityHandle} from "../core/entity";
import {PREDICTION_HISTORY_CAPACITY_TICKS} from "./ghostPrediction";
import {LagCompensatedPosition} from "./lagCompensatedPosition";
import {LagCompensationHistory} from "./lagCompensationHistory";

const TICKS_PER_SNAPSHOT = 3;
const FIRST_TICK = 1;
const LAST_TICK = 12;
const GENERATION = 1;
const TARGET_INDEX = 7;
const OTHER_INDEX = 8;
const LATE_TARGET_INDEX = 9;
const TARGET = makeEntityHandle(TARGET_INDEX, GENERATION);
const OTHER = makeEntityHandle(OTHER_INDEX, GENERATION);
const LATE_TARGET = makeEntityHandle(LATE_TARGET_INDEX, GENERATION);
const LATE_FIRST_TICK = 5;
const NO_TELEPORTS = 0;
const ONE_TELEPORT = 1;
const TELEPORT_TICK = 8;
const SNAPSHOT_TICK = 6;
const NEXT_SNAPSHOT_TICK = 9;
const BETWEEN_SNAPSHOTS = 7.5;
const QUARTER_PAST_SNAPSHOT = 6.25;
const QUARTER_PAST_NEXT_SNAPSHOT = 9.25;
const ONE_ENTITY = 1;
const BEFORE_LATE_SNAPSHOT = 5.5;
const LATE_SNAPSHOT = 6;
const LATEST_SNAPSHOT = 12;
const PAST_LATEST_SNAPSHOT = 12.5;
const Y_PER_TICK = 0.5;
const Z_UNITS = -3;

interface Recorded {
    readonly x: number;
    readonly y: number;
    readonly z: number;
}

function curvedAt(tick: number): Recorded {
    return {x: tick * tick, y: tick * Y_PER_TICK, z: Z_UNITS};
}

function lerp(older: number, newer: number, blend: number): number {
    return older + (newer - older) * blend;
}

function expectedBetween(olderTick: number, newerTick: number, viewTick: number): Recorded {
    const older = curvedAt(olderTick), newer = curvedAt(newerTick), blend = (viewTick - olderTick) / (newerTick - olderTick);
    return {x: lerp(older.x, newer.x, blend), y: lerp(older.y, newer.y, blend), z: lerp(older.z, newer.z, blend)};
}

function recordTicks(history: LagCompensationHistory, firstTick: number, lastTick: number, teleportsAt: (tick: number) => number): void {
    for (let tick = firstTick; tick <= lastTick; tick++) {
        history.beginTick(tick);
        const place = curvedAt(tick);
        history.record(TARGET, place.x, place.y, place.z, teleportsAt(tick));
        history.finishTick();
    }
}

function lookUp(history: LagCompensationHistory, viewTick: number, entity = TARGET): Recorded | undefined {
    const out = new LagCompensatedPosition();
    return history.positionAt(entity, viewTick, TICKS_PER_SNAPSHOT, out) ? {x: out.x, y: out.y, z: out.z} : undefined;
}

describe("LagCompensationHistory", () => {
    test("a view tick between two snapshot ticks lerps their records, ignoring the ticks between them, and a snapshot tick takes its own record", () => {
        const history = new LagCompensationHistory();
        recordTicks(history, FIRST_TICK, LAST_TICK, () => NO_TELEPORTS);
        expect(lookUp(history, BETWEEN_SNAPSHOTS)).toEqual(expectedBetween(SNAPSHOT_TICK, NEXT_SNAPSHOT_TICK, BETWEEN_SNAPSHOTS));
        expect(lookUp(history, QUARTER_PAST_SNAPSHOT)).toEqual(expectedBetween(SNAPSHOT_TICK, NEXT_SNAPSHOT_TICK, QUARTER_PAST_SNAPSHOT));
        expect(lookUp(history, BETWEEN_SNAPSHOTS)).not.toEqual(expectedBetween(Math.floor(BETWEEN_SNAPSHOTS), Math.ceil(BETWEEN_SNAPSHOTS), BETWEEN_SNAPSHOTS));
        expect(lookUp(history, SNAPSHOT_TICK)).toEqual(curvedAt(SNAPSHOT_TICK));
    });

    test("a teleport between the two snapshot ticks takes the older record, as the interpolated ghost does", () => {
        const history = new LagCompensationHistory();
        recordTicks(history, FIRST_TICK, LAST_TICK, tick => tick >= TELEPORT_TICK ? ONE_TELEPORT : NO_TELEPORTS);
        expect(lookUp(history, BETWEEN_SNAPSHOTS)).toEqual(curvedAt(SNAPSHOT_TICK));
        expect(lookUp(history, QUARTER_PAST_NEXT_SNAPSHOT)).toEqual(expectedBetween(NEXT_SNAPSHOT_TICK, LATEST_SNAPSHOT, QUARTER_PAST_NEXT_SNAPSHOT));
    });

    test("past the newest snapshot tick it holds the newest record; before an entity's first record, or for an entity never recorded, it was not seen", () => {
        const history = new LagCompensationHistory();
        for (let tick = FIRST_TICK; tick <= LAST_TICK; tick++) {
            history.beginTick(tick);
            const place = curvedAt(tick);
            history.record(TARGET, place.x, place.y, place.z, NO_TELEPORTS);
            if (tick >= LATE_FIRST_TICK) history.record(LATE_TARGET, place.x, place.y, place.z, NO_TELEPORTS);
            history.finishTick();
        }
        expect(lookUp(history, PAST_LATEST_SNAPSHOT)).toEqual(curvedAt(LATEST_SNAPSHOT));
        expect(lookUp(history, BEFORE_LATE_SNAPSHOT, LATE_TARGET)).toBeUndefined();
        expect(lookUp(history, LATE_SNAPSHOT, LATE_TARGET)).toEqual(curvedAt(LATE_SNAPSHOT));
        expect(lookUp(history, BETWEEN_SNAPSHOTS, OTHER)).toBeUndefined();
    });

    test("an entity not recorded in a tick is dropped, and records older than the history capacity are gone", () => {
        const history = new LagCompensationHistory();
        recordTicks(history, FIRST_TICK, LAST_TICK, () => NO_TELEPORTS);
        history.beginTick(LAST_TICK + 1);
        history.record(OTHER, Z_UNITS, Z_UNITS, Z_UNITS, NO_TELEPORTS);
        history.finishTick();
        expect([history.entityCount, lookUp(history, SNAPSHOT_TICK)]).toEqual([ONE_ENTITY, undefined]);
        const longHistory = new LagCompensationHistory();
        recordTicks(longHistory, FIRST_TICK, SNAPSHOT_TICK + PREDICTION_HISTORY_CAPACITY_TICKS, () => NO_TELEPORTS);
        expect(lookUp(longHistory, SNAPSHOT_TICK)).toBeUndefined();
        expect(lookUp(longHistory, SNAPSHOT_TICK + TICKS_PER_SNAPSHOT)).toEqual(curvedAt(SNAPSHOT_TICK + TICKS_PER_SNAPSHOT));
    });
});
