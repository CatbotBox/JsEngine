import {describe, expect, test} from "../../engine/testing/harness";
import {EntityCommandBufferSystem, World} from "../../engine/core";
import type {Component, Entity} from "../../engine/core";
import {Velocity} from "../../engine/motion";
import {PredictedSimulationGroup} from "../../engine/network/predictedSimulationGroup";
import {consoleMessagesDuring} from "../../engine/testing/consoleCapture";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {Repeater, RepeaterStarted, RepeaterSystem} from "./fixtures/generated/predictedReplay";

const RESIMULATING = true;
const NOT_RESIMULATING = false;
const DISABLED = false;
const ENABLED = true;
const REPLAYED_TICKS = 3;
const CATCH_UP_TICKS = 3;
const FRAMES = 2;
const FIRST_TICK = 1;
const ONE_BEGIN = 1;
const KEPT_PUSH = 5;
const DEFAULT_PUSH = 0;
const BEGIN_TEXT = "begun";

type RepeaterFlag = "destroy" | "mark" | "unmark" | "hide" | "show";

interface RepeaterSetup {
    readonly flags: Partial<Record<RepeaterFlag, boolean>>;
    readonly push?: number;
    readonly startsDisabled?: boolean;
}

interface Outcome {
    readonly exists: boolean;
    readonly enabled?: boolean;
    readonly push?: number;
    readonly begins?: number;
}

type Frame = (world: World) => void;

const GONE: Outcome = {exists: false};

function playBack(world: World): void {
    world.getOrCreateSystem(EntityCommandBufferSystem).update();
}

function predictedGroupOf(world: World): PredictedSimulationGroup {
    return world.getOrCreateSystem(PredictedSimulationGroup);
}

function serverFrame(world: World): void {
    predictedGroupOf(world).simulateTick(FIRST_TICK, NOT_RESIMULATING);
    playBack(world);
}

function replayingFrame(world: World): void {
    const group = predictedGroupOf(world);
    for (let replayed = 0; replayed < REPLAYED_TICKS; replayed++) group.simulateTick(FIRST_TICK + replayed, RESIMULATING);
    group.simulateTick(FIRST_TICK + REPLAYED_TICKS, NOT_RESIMULATING);
    playBack(world);
}

function catchUpFrame(world: World): void {
    const group = predictedGroupOf(world);
    for (let ahead = 0; ahead < CATCH_UP_TICKS; ahead++) group.simulateTick(FIRST_TICK + ahead, NOT_RESIMULATING);
    playBack(world);
}

function repeaterWorld(): World {
    const world = new World({platform: new MemoryPlatform()});
    world.getOrCreateSystem(RepeaterSystem);
    return world;
}

function repeaterEntity(world: World, {flags, push, startsDisabled}: RepeaterSetup): Entity {
    const components: Component[] = [Object.assign(new Repeater(), flags)];
    if (push !== undefined) components.push(Object.assign(new Velocity(), {xUnitsPerSecond: push}));
    const entity = world.entityManager.createEntity("repeater", components);
    if (startsDisabled === true) world.entityManager.setEnabledState(entity, DISABLED);
    return entity;
}

function outcomeOf(world: World, entity: Entity): Outcome {
    const entities = world.entityManager;
    if (!entities.exists(entity)) return GONE;
    return {
        exists: true,
        enabled: entities.isEnabled(entity),
        push: entities.getComponent<Velocity>(entity, Velocity)?.xUnitsPerSecond,
        begins: entities.getComponent<Repeater>(entity, Repeater)!.begins,
    };
}

function outcomesAfter(setups: readonly RepeaterSetup[], frame: Frame): Outcome[] {
    const world = repeaterWorld();
    const entities = setups.map(setup => repeaterEntity(world, setup));
    consoleMessagesDuring("log", () => {
        for (let played = 0; played < FRAMES; played++) frame(world);
    });
    return entities.map(entity => outcomeOf(world, entity));
}

function expectSameAsServer(setups: readonly RepeaterSetup[], expected: readonly Outcome[]): void {
    const served = outcomesAfter(setups, serverFrame);
    expect(served).toEqual([...expected]);
    expect(outcomesAfter(setups, replayingFrame)).toEqual(served);
    expect(outcomesAfter(setups, catchUpFrame)).toEqual(served);
}

function kept(push: number | undefined, enabled: boolean = ENABLED): Outcome {
    return {exists: true, enabled, push, begins: ONE_BEGIN};
}

describe("a predicted graph when several predicted ticks run in one frame", () => {
    for (const [name, frame] of [["replays", replayingFrame], ["catch-up ticks", catchUpFrame]] as const) {
        test(`Begin runs once per entity, its print included, through ${name}, and later frames do not run it again`, () => {
            const world = repeaterWorld();
            const entity = repeaterEntity(world, {flags: {}});
            const prints = consoleMessagesDuring("log", () => {
                for (let played = 0; played < FRAMES; played++) frame(world);
            });
            expect(prints).toEqual([BEGIN_TEXT]);
            expect(outcomeOf(world, entity)).toEqual(kept(undefined));
            expect(world.entityManager.hasComponent(entity, RepeaterStarted)).toBe(true);
        });
    }

    test("destroying the entity on every tick destroys it once and leaves the others, as the server's single tick does", () => {
        expectSameAsServer([{flags: {destroy: true}}, {flags: {}}], [GONE, kept(undefined)]);
    });

    test("adding a component on every tick adds one with its defaults, and keeps the values of one the entity already has, as the server's single tick does", () => {
        expectSameAsServer([{flags: {mark: true}}, {flags: {mark: true}, push: KEPT_PUSH}], [kept(DEFAULT_PUSH), kept(KEPT_PUSH)]);
    });

    test("removing a component on every tick removes it once and then finds nothing to remove, as the server's single tick does", () => {
        expectSameAsServer([{flags: {unmark: true}, push: KEPT_PUSH}, {flags: {unmark: true}}], [kept(undefined), kept(undefined)]);
    });

    test("disabling and enabling on every tick ends in the state the tick asks for last, as the server's single tick does", () => {
        expectSameAsServer(
            [{flags: {hide: true}}, {flags: {hide: true, show: true}}, {flags: {show: true}, startsDisabled: true}],
            [kept(undefined, DISABLED), kept(undefined), kept(undefined)],
        );
    });
});
