import {describe, expect, test} from "../../engine/testing/harness";
import {createSystems, EntityCommandBufferSystem, World} from "../../engine/core";
import type {Entity} from "../../engine/core";
import {GamepadAxis, GamepadAxisDirection, Input, inputMapOf, Key} from "../../engine/input";
import {DEFAULT_STICK_DEADZONE_FRACTION} from "../../engine/input/gamepadSettings";
import {GAMEPAD_SYSTEMS} from "../../engine/input/gamepadSystems";
import {MS_PER_SECOND, Vec} from "../../engine/math";
import {keyDown, padAxis, padConnected} from "../../engine/testing/inputEvents";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {LocalPosition} from "../../engine/translation";
import {Stopwatch, StopwatchSystem} from "./fixtures/generated/tickSeconds";
import {Steered, SteeredSystem, travel} from "./fixtures/generated/tickValues";

const TICK_MS = 50;
const LONGER_TICK_MS = 125;
const TICK_SECONDS = TICK_MS / MS_PER_SECOND;
const LONGER_TICK_SECONDS = LONGER_TICK_MS / MS_PER_SECOND;
const SPEED = 20;
const FULL_AXIS = 1;
const STICK_THRESHOLD = 0.5;
const STICK_TILT = 0.6;
const TILTED_AXIS = (STICK_TILT - DEFAULT_STICK_DEADZONE_FRACTION) / (1 - DEFAULT_STICK_DEADZONE_FRACTION);
const SCALES_OF_BOTH_CALLS = 1 + 2;
const SCRIPT_SCALE = 10;
const DIGITS = 5;
const AXIS_ACTIONS = 2;
const FUNCTION_CALLS_PER_ENTITY = 2;
const DISABLED = false;

function steeredWorld(): World {
    const world = new World({platform: new MemoryPlatform()});
    world.resources.insert(inputMapOf({
        right: {keys: [Key.D], gamepadAxes: [{axis: GamepadAxis.LeftX, direction: GamepadAxisDirection.Positive, threshold: STICK_THRESHOLD}]},
        left: {keys: [Key.A]},
    }));
    createSystems(world, [...GAMEPAD_SYSTEMS, SteeredSystem, EntityCommandBufferSystem]);
    return world;
}

function steeredIn(world: World): Entity {
    return world.entityManager.createEntity("steered", [new Steered(), new LocalPosition()]);
}

function stateOf(world: World, entity: Entity): Steered {
    return world.entityManager.getComponent<Steered>(entity, Steered)!;
}

function xOf(world: World, entity: Entity): number {
    return Vec.x(world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!.xyz);
}

function actionReadsDuring(world: World, run: () => void): number {
    const input = world.resources.get(Input), actionValue = input.actionValue.bind(input);
    let reads = 0;
    input.actionValue = action => {
        reads++;
        return actionValue(action);
    };
    run();
    input.actionValue = actionValue;
    return reads;
}

describe("values a graph's system computes once per tick", () => {
    test("Action Axis follows a key and Tick Seconds the length of each tick", () => {
        const world = steeredWorld(), steered = steeredIn(world);
        world.step(TICK_MS);
        expect(xOf(world, steered)).toBe(0);
        world.resources.get(Input).enqueue(keyDown(Key.D));
        world.step(TICK_MS);
        expect(xOf(world, steered)).toBeCloseTo(SPEED * TICK_SECONDS, DIGITS);
        world.step(LONGER_TICK_MS);
        expect(xOf(world, steered)).toBeCloseTo(SPEED * (TICK_SECONDS + LONGER_TICK_SECONDS), DIGITS);
    });

    test("Action Axis gives a stick's tilt", () => {
        const world = steeredWorld(), steered = steeredIn(world), input = world.resources.get(Input);
        input.enqueue(padConnected());
        input.enqueue(padAxis(GamepadAxis.LeftX, STICK_TILT));
        world.step(TICK_MS);
        expect(xOf(world, steered)).toBeCloseTo(TILTED_AXIS * SPEED * TICK_SECONDS, DIGITS);
    });

    test("Begin already sees the values of its own tick", () => {
        const world = steeredWorld(), steered = steeredIn(world);
        world.resources.get(Input).enqueue(keyDown(Key.A));
        world.step(TICK_MS);
        expect(stateOf(world, steered).startAxis).toBe(-FULL_AXIS);
    });

    test("a graph function called from two places, and from a script, reads the values of the tick it runs in", () => {
        const world = steeredWorld(), steered = steeredIn(world);
        world.resources.get(Input).enqueue(keyDown(Key.D));
        world.step(TICK_MS);
        expect(stateOf(world, steered).travelled).toBeCloseTo(SCALES_OF_BOTH_CALLS * TICK_SECONDS, DIGITS);
        world.step(LONGER_TICK_MS);
        const ticked = SCALES_OF_BOTH_CALLS * (TICK_SECONDS + LONGER_TICK_SECONDS);
        expect(stateOf(world, steered).travelled).toBeCloseTo(ticked, DIGITS);
        travel(world, steered, SCRIPT_SCALE);
        expect(stateOf(world, steered).travelled).toBeCloseTo(ticked + SCRIPT_SCALE * LONGER_TICK_SECONDS, DIGITS);
    });

    test("the system reads the input once however many entities and nodes use it; each function call reads it once more", () => {
        const world = steeredWorld();
        const readsWith = (entities: number): number => {
            while (stepped.length < entities) stepped.push(steeredIn(world));
            return actionReadsDuring(world, () => world.step(TICK_MS));
        };
        const stepped: Entity[] = [];
        const readsOf = (entities: number): number => AXIS_ACTIONS * (1 + entities * FUNCTION_CALLS_PER_ENTITY);
        expect([readsWith(1), readsWith(3)]).toEqual([readsOf(1), readsOf(3)]);
    });

    test("a system without matching entities reads nothing, and starts when the first entity comes", () => {
        const world = steeredWorld(), hidden = steeredIn(world);
        world.entityManager.setEnabledState(hidden, DISABLED);
        world.resources.get(Input).enqueue(keyDown(Key.D));
        expect(actionReadsDuring(world, () => world.step(TICK_MS))).toBe(0);
        const steered = steeredIn(world);
        world.step(TICK_MS);
        expect([xOf(world, hidden), xOf(world, steered)]).toEqual([0, SPEED * TICK_SECONDS]);
    });

    test("a system that includes disabled entities runs without any entity, and counts a disabled one's seconds", () => {
        const world = new World({platform: new MemoryPlatform()});
        createSystems(world, [StopwatchSystem]);
        world.step(TICK_MS);
        const stopwatch = world.entityManager.createEntity("stopwatch", [new Stopwatch()]);
        world.entityManager.setEnabledState(stopwatch, DISABLED);
        world.step(TICK_MS);
        world.step(LONGER_TICK_MS);
        expect(world.entityManager.getComponent<Stopwatch>(stopwatch, Stopwatch)!.elapsed).toBeCloseTo(TICK_SECONDS + LONGER_TICK_SECONDS, DIGITS);
    });
});
