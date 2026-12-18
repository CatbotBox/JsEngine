import {describe, expect, test} from "../../engine/testing/harness";
import {World} from "../../engine/core";
import type {Entity} from "../../engine/core";
import {Vec3} from "../../engine/math";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {Alarm, AlarmSystem} from "./fixtures/generated/customEvents";

const LOUDNESS = 3;
const AT = Vec3.alloc(1, 2, 3);
const CALLS_PER_TICK = 2;
const NO_RINGS = 0;
const ONE_RING = 1;
const ONE_CALL = 1;
const START_TICK = 0;
const FIRST_TICK = 1;
const SECOND_TICK = 2;
const THIRD_TICK = 3;
const KEPT_TICKS = 2;
const ONE_TICK = 1;
const TWO_TICKS = 2;
const SKIPPED_TICKS = 10;
const CHAINED_UPDATES = 6;
const UPDATES_BEFORE_FIRST_RING = 2;
const HELD_UNTIL_TICK = 5;
const ENABLED = true;
const DISABLED = false;

interface AlarmWorld {
    readonly world: World;
    readonly owner: Entity;
}

function alarmWorld(): AlarmWorld {
    const world = new World({platform: new MemoryPlatform()});
    return {world, owner: world.entityManager.createEntity("owner", [new Alarm()])};
}

function raiseRings(alarms: AlarmWorld, calls: number = CALLS_PER_TICK): void {
    for (let call = 0; call < calls; call++) Alarm.raiseRang(alarms.world, alarms.owner, LOUDNESS, alarms.owner, AT);
}

function atTick(alarms: AlarmWorld, tick: number): void {
    alarms.world.time.tickCount = tick;
}

function updateAt(alarms: AlarmWorld, tick: number): void {
    atTick(alarms, tick);
    alarms.world.getOrCreateSystem(AlarmSystem).update();
}

function ringsOf(alarms: AlarmWorld): number | undefined {
    return alarms.world.entityManager.getComponent<Alarm>(alarms.owner, Alarm)?.rings;
}

describe("custom event queues keep a call only until the graph's next update", () => {
    test("a call raised while the graph's system is not in the world is dropped, so the system never runs it once added", () => {
        const alarms = alarmWorld();
        raiseRings(alarms);
        updateAt(alarms, START_TICK);
        expect(ringsOf(alarms)).toBe(NO_RINGS);
    });

    test("a call raised while the graph's system is disabled is dropped", () => {
        const alarms = alarmWorld();
        const system = alarms.world.getOrCreateSystem(AlarmSystem);
        system.enabled = DISABLED;
        raiseRings(alarms);
        system.enabled = ENABLED;
        updateAt(alarms, START_TICK);
        expect(ringsOf(alarms)).toBe(NO_RINGS);
    });

    test("a call raised during a tick is handled at the graph's next update, and calls the graph raises for itself chain one step per tick", () => {
        const raisedAfterUpdate = alarmWorld();
        updateAt(raisedAfterUpdate, FIRST_TICK);
        raiseRings(raisedAfterUpdate);
        updateAt(raisedAfterUpdate, SECOND_TICK);
        expect(ringsOf(raisedAfterUpdate)).toBe(CALLS_PER_TICK);

        const chained = alarmWorld();
        for (let tick = FIRST_TICK; tick <= CHAINED_UPDATES; tick++) updateAt(chained, tick);
        expect(ringsOf(chained)).toBe(CHAINED_UPDATES - UPDATES_BEFORE_FIRST_RING);
    });

    test("calls raised before a tick the graph's system skipped are discarded", () => {
        const alarms = alarmWorld();
        alarms.world.getOrCreateSystem(AlarmSystem);
        atTick(alarms, FIRST_TICK);
        raiseRings(alarms);
        atTick(alarms, SECOND_TICK);
        raiseRings(alarms, ONE_CALL);
        updateAt(alarms, THIRD_TICK);
        expect(ringsOf(alarms)).toBe(ONE_RING);
    });

    test("a skipped system's queue keeps only the calls of the last two ticks", () => {
        const alarms = alarmWorld();
        const system = alarms.world.getOrCreateSystem(AlarmSystem);
        for (let tick = FIRST_TICK; tick <= SKIPPED_TICKS; tick++) {
            atTick(alarms, tick);
            raiseRings(alarms);
        }
        system.enabled = DISABLED;
        system.enabled = ENABLED;
        updateAt(alarms, SKIPPED_TICKS + ONE_TICK);
        expect(ringsOf(alarms)).toBe(KEPT_TICKS * CALLS_PER_TICK);
    });

    test("calls queued when the graph's system is held run at its first update after it is let go", () => {
        const alarms = alarmWorld();
        const system = alarms.world.getOrCreateSystem(AlarmSystem);
        updateAt(alarms, FIRST_TICK);
        system.enabled = DISABLED;
        atTick(alarms, HELD_UNTIL_TICK);
        system.enabled = ENABLED;
        updateAt(alarms, HELD_UNTIL_TICK + ONE_TICK);
        updateAt(alarms, HELD_UNTIL_TICK + TWO_TICKS);
        expect(ringsOf(alarms)).toBe(ONE_RING);
    });

    test("a destroyed graph system takes its queued calls with it", () => {
        const alarms = alarmWorld();
        alarms.world.getOrCreateSystem(AlarmSystem);
        raiseRings(alarms);
        alarms.world.removeSystem(AlarmSystem);
        updateAt(alarms, START_TICK);
        expect(ringsOf(alarms)).toBe(NO_RINGS);
    });
});
