import {describe, expect, test} from "../../src/engine/testing/harness";
import {EntityQuery} from "../../src/engine/core";
import type {Component, ComponentCtor, Entity} from "../../src/engine/core";
import {Key, NO_MODIFIERS, PointerButton} from "../../src/engine/input";
import {Camera, ScreenSize} from "../../src/engine/rendering";
import {LocalPosition} from "../../src/engine/translation";
import {UiText} from "../../src/engine/ui";
import {Crate} from "../../docs/examples/crate-tower/scripts/tower";
import {Score} from "../../docs/examples/first-game/scripts/coins";
import {ScoreText} from "../../docs/examples/first-game/scripts/scoreText";
import {PointerInWorld} from "../../docs/examples/flock/scripts/pointerInWorld";
import {Afraid, Wandering} from "../../docs/examples/flock/scripts/sheep";
import {runExampleOnCells, runExampleOnPixels} from "./exampleRun";
import type {ExampleRun} from "./exampleRun";

const FIRST_GAME = "examples/first-game";
const FLOCK = "examples/flock";
const CRATE_TOWER = "examples/crate-tower";
const RUN_TICKS = 60;
const SETTLING_TICKS = 10;
const TICKS_RIGHT_TO_COIN = 55;
const TICKS_DOWN_TO_COIN = 25;
const HEARING_UNITS = 20;
const HEARING_EDGE_UNITS = 1;
const TOPPLED_UNITS = 0.5;
const HALF = 0.5;
const RUN_TIMEOUT_MS = 60_000;

type AnyExampleRun = ExampleRun<unknown>;
type StartExample = (directory: string) => Promise<AnyExampleRun>;

interface Place {
    readonly x: number;
    readonly y: number;
    readonly z: number;
}

const BACKENDS: readonly (readonly [name: string, start: StartExample])[] = [
    ["pixels", directory => runExampleOnPixels(directory)],
    ["cells", directory => runExampleOnCells(directory)],
];

function entitiesWith({world}: AnyExampleRun, ...components: readonly ComponentCtor<Component>[]): readonly Entity[] {
    const found: Entity[] = [];
    new EntityQuery(world, components).stream({}, {includeEntity: true}).forEach(({entity}) => found.push(entity));
    return found;
}

function placeOf({world}: AnyExampleRun, entity: Entity): Place {
    const {x, y, z} = world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!;
    return {x, y, z};
}

function hold(run: AnyExampleRun, key: Key, ticks: number): void {
    run.input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
    run.runTicks(ticks);
    run.input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
    run.runTicks(1);
}

function clickInTheMiddle(run: AnyExampleRun): void {
    const [camera] = entitiesWith(run, Camera, ScreenSize);
    const screen = run.world.entityManager.getComponent<ScreenSize>(camera, ScreenSize)!;
    const middle = {x: screen.x * HALF, y: screen.y * HALF};
    run.input.enqueue({type: "pointerDown", button: PointerButton.Left, ...middle, ...NO_MODIFIERS});
    run.runTicks(1);
    run.input.enqueue({type: "pointerUp", button: PointerButton.Left, ...middle, ...NO_MODIFIERS});
}

function movedCrates(run: AnyExampleRun, before: ReadonlyMap<Entity, Place>): number {
    return [...before].filter(([crate, from]) => {
        const to = placeOf(run, crate);
        return Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) > TOPPLED_UNITS;
    }).length;
}

for (const [backend, start] of BACKENDS) {
    describe(`the examples on ${backend}`, () => {
        for (const example of [FIRST_GAME, FLOCK, CRATE_TOWER]) {
            test(`${example} runs and draws`, async () => {
                const run = await start(example);
                run.runTicks(RUN_TICKS);
                expect(run.lastFrame() === undefined).toBe(false);
            }, RUN_TIMEOUT_MS);
        }

        test("picking up a coin raises the score", async () => {
            const run = await start(FIRST_GAME);
            run.runTicks(SETTLING_TICKS);
            const shown = () => run.world.entityManager.getComponent<UiText>(entitiesWith(run, ScoreText)[0], UiText)!.text;
            expect([run.world.resources.getOrCreate(Score).points, shown()]).toEqual([0, "Score: 0"]);
            hold(run, Key.Right, TICKS_RIGHT_TO_COIN);
            hold(run, Key.Down, TICKS_DOWN_TO_COIN);
            expect([run.world.resources.getOrCreate(Score).points, shown()]).toEqual([1, "Score: 1"]);
        }, RUN_TIMEOUT_MS);

        test("whistling takes the fear from the sheep that hear it, and only from those", async () => {
            const run = await start(FLOCK);
            run.runTicks(SETTLING_TICKS);
            const sheep = entitiesWith(run, Wandering), isAfraid = (entity: Entity) => run.world.entityManager.hasComponent(entity, Afraid);
            expect([sheep.length > 0, sheep.every(isAfraid)]).toEqual([true, true]);
            const places = new Map(sheep.map(entity => [entity, placeOf(run, entity)]));
            clickInTheMiddle(run);
            run.runTicks(1);
            const pointer = run.world.resources.get(PointerInWorld);
            const distanceOf = (entity: Entity) => Math.hypot(places.get(entity)!.x - pointer.x, places.get(entity)!.y - pointer.y);
            const near = sheep.filter(entity => distanceOf(entity) < HEARING_UNITS - HEARING_EDGE_UNITS), far = sheep.filter(entity => distanceOf(entity) > HEARING_UNITS + HEARING_EDGE_UNITS);
            expect([near.length > 0, far.length > 0]).toEqual([true, true]);
            expect([near.filter(isAfraid).length, far.filter(isAfraid).length]).toEqual([0, far.length]);
            run.runTicks(RUN_TICKS);
        }, RUN_TIMEOUT_MS);

        test("the tower stands until a thrown ball topples it", async () => {
            const run = await start(CRATE_TOWER);
            run.runTicks(SETTLING_TICKS);
            const before = new Map(entitiesWith(run, Crate).map(crate => [crate, placeOf(run, crate)]));
            run.runTicks(RUN_TICKS);
            expect([before.size > 0, movedCrates(run, before)]).toEqual([true, 0]);
            clickInTheMiddle(run);
            run.runTicks(RUN_TICKS);
            expect(movedCrates(run, before)).toBeGreaterThan(1);
        }, RUN_TIMEOUT_MS);
    });
}
