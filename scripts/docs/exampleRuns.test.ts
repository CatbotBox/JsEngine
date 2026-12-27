import {afterEach, describe, expect, test} from "../../src/engine/testing/harness";
import {EntityQuery} from "../../src/engine/core";
import type {Component, ComponentCtor, Entity} from "../../src/engine/core";
import {Key, NO_MODIFIERS, PointerButton} from "../../src/engine/input";
import {BoxCollider, CapsuleCollider, PhysicsBody, SphereCollider} from "../../src/engine/physics";
import {Camera, Color, ScreenSize} from "../../src/engine/rendering";
import {RenderMesh} from "../../src/engine/rendering/3d";
import {LocalPosition} from "../../src/engine/translation";
import {UiText} from "../../src/engine/ui";
import {Score} from "../../docs/examples/first-game/scripts/coins";
import {ScoreText} from "../../docs/examples/first-game/scripts/scoreText";
import {Flock} from "../../docs/examples/flock/scripts/flockSize";
import {PointerInWorld} from "../../docs/examples/flock/scripts/pointerInWorld";
import {Afraid, Wandering} from "../../docs/examples/flock/scripts/sheep";
import {FallsAgain} from "../../docs/examples/physics/scripts/fallsAgain";
import {Lift} from "../../docs/examples/physics/scripts/lift";
import {Plate} from "../../docs/examples/physics/scripts/plates";
import {Ball, Crate} from "../../docs/examples/physics/scripts/tower";
import {runExampleOnCells, runExampleOnPixels, stopExampleWorlds} from "./exampleRun";
import type {ExampleRun} from "./exampleRun";
import {drawMeshesCoarsely} from "./testing/sketch";

afterEach(stopExampleWorlds);

const FIRST_GAME = "examples/first-game";
const FLOCK = "examples/flock";
const PHYSICS = "examples/physics";
const PHYSICS_SCENES = ["tower", "bodies", "colliders", "friction", "bounce", "wall", "touch"] as const;
const RUN_TICKS = 60;
const SETTLING_TICKS = 10;
const TICKS_RIGHT_TO_COIN = 55;
const TICKS_DOWN_TO_COIN = 25;
const HEARING_UNITS = 20;
const HEARING_EDGE_UNITS = 1;
const MOVED_UNITS = 0.5;
const STILL_UNITS = 0.02;
const RIDING_UNITS = 0.1;
const TOWER_CRATES = 45;
const TICKS_UP = 90;
const TICKS_ASLEEP = 200;
const TICKS_IN_A_MINUTE = 3600;
const LEAST_SHEEP_IN_A_QUARTER = 3;
const TICKS_ROLLING = 120;
const TICKS_FALLING = 60;
const TICKS_AFTER_DROP = 90;
const FREE_COLOR = Color.hex("#8f7fd6");
const PRESSED_COLOR = Color.hex("#35d0a5");
const HALF = 0.5;
const RUN_TIMEOUT_MS = 60_000;

type AnyExampleRun = ExampleRun<unknown>;
type StartExample = (directory: string, scene?: string) => Promise<AnyExampleRun>;
type PhysicsScene = typeof PHYSICS_SCENES[number];

interface Place {
    readonly x: number;
    readonly y: number;
    readonly z: number;
}

const BACKENDS: readonly (readonly [name: string, start: StartExample])[] = [
    ["pixels", (directory, scene) => runExampleOnPixels(directory, undefined, drawMeshesCoarsely, scene)],
    ["cells", (directory, scene) => runExampleOnCells(directory, undefined, undefined, scene)],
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

function placesOf(run: AnyExampleRun, component: ComponentCtor<Component>): ReadonlyMap<Entity, Place> {
    return new Map(entitiesWith(run, component).map(entity => [entity, placeOf(run, entity)]));
}

function movedUnits(run: AnyExampleRun, before: ReadonlyMap<Entity, Place>): readonly number[] {
    return [...before].map(([entity, from]) => {
        const to = placeOf(run, entity);
        return Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
    });
}

function changeBodies(run: AnyExampleRun, change: Partial<PhysicsBody>): void {
    for (const entity of entitiesWith(run, FallsAgain, PhysicsBody)) Object.assign(run.world.entityManager.getComponent<PhysicsBody>(entity, PhysicsBody)!, change);
}

function platesOf(run: AnyExampleRun): readonly {readonly bodies: number, readonly color: Color}[] {
    const {entityManager} = run.world;
    return entitiesWith(run, Plate).map(entity => ({
        bodies: entityManager.getComponent<Plate>(entity, Plate)!.bodiesOnIt,
        color: entityManager.getComponent<RenderMesh>(entity, RenderMesh)!.color,
    }));
}

for (const [backend, start] of BACKENDS) {
    describe(`the examples on ${backend}`, () => {
        for (const example of [FIRST_GAME, FLOCK]) {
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

        test("a flock that nobody disturbs stays spread over the field and walks around", async () => {
            const run = await start(FLOCK);
            run.runTicks(TICKS_IN_A_MINUTE);
            const before = placesOf(run, Wandering), places = [...before.values()];
            const quarters = [-1, 1].flatMap(across => [-1, 1].map(down => places.filter(({x, y}) => x * across > 0 && y * down > 0).length));
            expect(Math.min(...quarters)).toBeGreaterThan(LEAST_SHEEP_IN_A_QUARTER);
            run.runTicks(RUN_TICKS);
            expect(movedUnits(run, before).filter(units => units > MOVED_UNITS).length).toBeGreaterThan(places.length * HALF);
        }, RUN_TIMEOUT_MS);

        test("the flock follows its size, also below zero", async () => {
            const run = await start(FLOCK);
            run.runTicks(1);
            const [flock] = entitiesWith(run, Flock);
            for (const [size, sheep] of [[1, 1], [70, 70], [-5, 0], [40, 40]]) {
                run.world.entityManager.getComponent<Flock>(flock, Flock)!.size = size;
                run.runTicks(RUN_TICKS);
                expect(entitiesWith(run, Wandering).length).toBe(sheep);
            }
        }, RUN_TIMEOUT_MS);

        const startPhysics = async (scene: PhysicsScene) => {
            const run = await start(PHYSICS, `scenes/${scene}.scene.json`);
            run.runTicks(1);
            return run;
        };

        for (const scene of PHYSICS_SCENES) {
            test(`the physics scene ${scene} runs and draws`, async () => {
                const run = await startPhysics(scene);
                run.runTicks(RUN_TICKS);
                expect([run.lastFrame() === undefined, entitiesWith(run, PhysicsBody).length > 1]).toEqual([false, true]);
            }, RUN_TIMEOUT_MS);
        }

        for (const [way, throwBall] of [["a click", clickInTheMiddle], ["the action throwBall", (run: AnyExampleRun) => hold(run, Key.Enter, 1)]] as const) {
            test(`the tower stands until ${way} throws a ball at it, and the action again builds it anew`, async () => {
                const run = await startPhysics("tower");
                run.runTicks(SETTLING_TICKS);
                const before = placesOf(run, Crate);
                run.runTicks(RUN_TICKS);
                expect([before.size, Math.max(...movedUnits(run, before)) < STILL_UNITS]).toEqual([TOWER_CRATES, true]);
                throwBall(run);
                run.runTicks(RUN_TICKS);
                expect([entitiesWith(run, Ball).length, movedUnits(run, before).filter(units => units > MOVED_UNITS).length > 1]).toEqual([1, true]);
                hold(run, Key.Space, 1);
                expect([entitiesWith(run, Ball).length, entitiesWith(run, Crate).filter(crate => before.has(crate)).length, entitiesWith(run, Crate).length]).toEqual([0, 0, TOWER_CRATES]);
            }, RUN_TIMEOUT_MS);
        }

        test("the lift carries its crate up", async () => {
            const run = await startPhysics("bodies");
            const [lift] = entitiesWith(run, Lift), onLift = entitiesWith(run, FallsAgain).find(crate => placeOf(run, crate).x === placeOf(run, lift).x)!;
            const gap = () => placeOf(run, onLift).y - placeOf(run, lift).y;
            const before = {y: placeOf(run, onLift).y, gap: gap()};
            run.runTicks(TICKS_UP);
            expect(placeOf(run, onLift).y - before.y).toBeGreaterThan(1);
            expect(Math.abs(gap() - before.gap)).toBeLessThan(RIDING_UNITS);
        }, RUN_TIMEOUT_MS);

        test("the crates stay on the ramp until their friction is taken away, and the action again puts them back", async () => {
            const run = await startPhysics("friction");
            const start = placesOf(run, FallsAgain);
            run.runTicks(SETTLING_TICKS);
            const settled = placesOf(run, FallsAgain);
            run.runTicks(TICKS_ASLEEP);
            expect([settled.size, Math.max(...movedUnits(run, settled)) < STILL_UNITS]).toEqual([4, true]);
            changeBodies(run, {friction: 0});
            run.runTicks(RUN_TICKS);
            expect(Math.min(...movedUnits(run, settled))).toBeGreaterThan(MOVED_UNITS);
            changeBodies(run, {friction: 0.6});
            hold(run, Key.Space, 1);
            expect(Math.max(...movedUnits(run, start))).toBeLessThan(RIDING_UNITS);
        }, RUN_TIMEOUT_MS);

        test("the crates also slide at a friction of 0.1", async () => {
            const run = await startPhysics("friction");
            changeBodies(run, {friction: 0.1});
            const before = placesOf(run, FallsAgain);
            run.runTicks(TICKS_ROLLING);
            expect(Math.min(...movedUnits(run, before))).toBeGreaterThan(MOVED_UNITS);
        }, RUN_TIMEOUT_MS);

        test("the ball and the capsule get farther down the slope than the box", async () => {
            const run = await startPhysics("colliders");
            const before = placesOf(run, FallsAgain);
            run.runTicks(TICKS_ROLLING);
            const wayOf = (collider: ComponentCtor<Component>) => {
                const [entity] = entitiesWith(run, FallsAgain, collider);
                return before.get(entity)!.z - placeOf(run, entity).z;
            };
            const box = wayOf(BoxCollider);
            expect([box > MOVED_UNITS, wayOf(SphereCollider) > box + 1, wayOf(CapsuleCollider) > box + 1]).toEqual([true, true, true]);
        }, RUN_TIMEOUT_MS);

        test("the balls bounce, and don't without restitution", async () => {
            const heightsAfterFall = async (change: Partial<PhysicsBody>) => {
                const run = await startPhysics("bounce");
                changeBodies(run, change);
                run.runTicks(TICKS_FALLING);
                const landed = placesOf(run, FallsAgain);
                run.runTicks(SETTLING_TICKS);
                return Math.max(...movedUnits(run, landed));
            };
            expect(await heightsAfterFall({})).toBeGreaterThan(MOVED_UNITS);
            expect(await heightsAfterFall({restitution: 0})).toBeLessThan(STILL_UNITS);
        }, RUN_TIMEOUT_MS);

        test("the plates count the crates on them and light up, and the action again lifts the crates off", async () => {
            const run = await startPhysics("touch");
            const free = {bodies: 0, color: FREE_COLOR};
            expect(platesOf(run)).toEqual([free, free, free]);
            run.runTicks(TICKS_AFTER_DROP);
            expect(platesOf(run).every(({bodies, color}) => bodies > 0 && color === PRESSED_COLOR)).toBe(true);
            hold(run, Key.Space, 1);
            expect(platesOf(run)).toEqual([free, free, free]);
        }, RUN_TIMEOUT_MS);
    });
}
