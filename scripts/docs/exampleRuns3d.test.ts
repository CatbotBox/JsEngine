import {readFileSync} from "fs";
import {join} from "path";
import {afterEach, describe, expect, test} from "../../src/engine/testing/harness";
import {nextTask} from "../../src/engine/testing/promises";
import {EntityQuery} from "../../src/engine/core";
import type {Component, ComponentCtor, Entity} from "../../src/engine/core";
import {Key, NO_MODIFIERS, PointerButton} from "../../src/engine/input";
import {asFloat32Array, Vec3} from "../../src/engine/math";
import {Camera, Color, ScreenSize} from "../../src/engine/rendering";
import {AmbientLight, DirectionalLight, FieldOfView, PointLight, RenderMesh} from "../../src/engine/rendering/3d";
import {PrefabInstance, SceneLoader} from "../../src/engine/scene";
import type {SceneDocument} from "../../src/engine/scene";
import {LocalPosition, LocalRotation, LocalScale, LocalToWorld} from "../../src/engine/translation";
import {Lamp} from "../../docs/examples/light/scripts/lamp";
import {Sun} from "../../docs/examples/light/scripts/sun";
import {Turning} from "../../docs/examples/light/scripts/turning";
import {Builder} from "../../docs/examples/street/scripts/builder";
import {DOCS_FOLDER, runExampleOnCells, runExampleOnPixels, stopExampleWorlds} from "./exampleRun";
import type {ExampleRun} from "./exampleRun";
import {drawMeshesCoarsely} from "./testing/sketch";

afterEach(stopExampleWorlds);

const STREET = "examples/street";
const LIGHT = "examples/light";
const SCENES = [[STREET, "street"], [STREET, "night"], [LIGHT, "lamp"], [LIGHT, "sun"], [LIGHT, "materials"]] as const;
const RUN_TICKS = 30;
const TICKS_WITH_CHANGE = 1;
const LONGEST_LOAD_TICKS = 100;
const HOUSES = 5;
const LOTS = 6;
const HOUSE_COLOR = Color.hex("#ffcf3a");
const OWN_COLOR = Color.hex("#ff6fa8");
const OWN_COLOR_OVERRIDE = "/RenderMesh.color";
const EXTREME_NUMBERS = [0, -1, 1000, 1e9];
const HALF = 0.5;
const LEFT_OF_MIDDLE = 0.3;
const BELOW_MIDDLE = 0.6;
const NEAR_UNITS = 0.1;
const KEY_TICKS = 30;
const NEW_LIGHT_COLOR = Color.hex("#35d0a5");
const LOW_SUN = {heightDegrees: 10, directionDegrees: 90};
const DEGREES_PER_PI_RADIANS = 180;
const LOW_SUN_RADIANS = LOW_SUN.heightDegrees * Math.PI / DEGREES_PER_PI_RADIANS;
const SAME_DIRECTION = 0.001;
const RUN_TIMEOUT_MS = 60_000;

type AnyExampleRun = ExampleRun<unknown>;
type StartExample = (directory: string, scene: string) => Promise<AnyExampleRun>;

const BACKENDS: readonly (readonly [name: string, start: StartExample])[] = [
    ["pixels", (directory, scene) => runExampleOnPixels(directory, undefined, drawMeshesCoarsely, scenePath(scene))],
    ["cells", (directory, scene) => runExampleOnCells(directory, undefined, undefined, scenePath(scene))],
];

const CHANGED_NUMBERS: readonly (readonly [component: ComponentCtor<Component>, fields: readonly string[]])[] = [
    [LocalScale, ["x", "y", "z"]],
    [LocalPosition, ["x", "y", "z"]],
    [LocalRotation, ["x", "y", "z", "w"]],
    [FieldOfView, ["radians"]],
    [AmbientLight, ["intensity"]],
    [DirectionalLight, ["intensity"]],
    [PointLight, ["intensity", "range"]],
    [Lamp, ["unitsPerSecond"]],
    [Sun, ["heightDegrees", "directionDegrees"]],
    [Turning, ["degreesPerSecond"]],
];

function scenePath(scene: string): string {
    return `scenes/${scene}.scene.json`;
}

function entitiesWith({world}: AnyExampleRun, ...components: readonly ComponentCtor<Component>[]): readonly Entity[] {
    const found: Entity[] = [];
    new EntityQuery(world, components).stream({}, {includeEntity: true}).forEach(({entity}) => found.push(entity));
    return found;
}

function componentsOf<T extends Component>(run: AnyExampleRun, component: ComponentCtor<T>, ...others: readonly ComponentCtor<Component>[]): readonly T[] {
    return entitiesWith(run, component, ...others).map(entity => run.world.entityManager.getComponent<T>(entity, component)!);
}

function hold(run: AnyExampleRun, key: Key, ticks: number): void {
    run.input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
    run.runTicks(ticks);
    run.input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
    run.runTicks(1);
}

function clickAt(run: AnyExampleRun, partOfWidth: number, partOfHeight: number): void {
    const [screen] = componentsOf(run, ScreenSize, Camera);
    const place = {x: screen.x * partOfWidth, y: screen.y * partOfHeight};
    run.input.enqueue({type: "pointerDown", button: PointerButton.Left, ...place, ...NO_MODIFIERS});
    run.runTicks(1);
    run.input.enqueue({type: "pointerUp", button: PointerButton.Left, ...place, ...NO_MODIFIERS});
    run.runTicks(1);
}

function housePlaces(run: AnyExampleRun): readonly string[] {
    return componentsOf(run, LocalPosition, LocalScale, RenderMesh).map(({x, y, z}) => [x, y, z].join(" "));
}

function lampPlace(run: AnyExampleRun): readonly [x: number, y: number, z: number] {
    const [{x, y, z}] = componentsOf(run, LocalPosition, Lamp);
    return [x, y, z];
}

function activeScene({world}: AnyExampleRun): string | undefined {
    return world.resources.get(SceneLoader).active()?.path;
}

async function runUntilScene(run: AnyExampleRun, scene: string): Promise<void> {
    for (let tick = 0; tick < LONGEST_LOAD_TICKS && activeScene(run) !== scenePath(scene); tick++) {
        await nextTask();
        run.runTicks(1);
    }
    run.runTicks(1);
}

function sceneDocument(directory: string, scene: string): SceneDocument {
    return JSON.parse(readFileSync(join(DOCS_FOLDER, directory, scenePath(scene)), "utf8")) as SceneDocument;
}

for (const scene of ["street", "night"]) {
    test(`exactly one of the five houses in the scene ${scene} has a colour of its own`, () => {
        const houses = sceneDocument(STREET, scene).entities.filter(({components}) => components[PrefabInstance.name] !== undefined);
        expect(houses.length).toBe(HOUSES);
        const overrides = houses.map(({components}) => components[PrefabInstance.name].overrides).filter(paths => Array.isArray(paths) && paths.length > 0);
        expect(overrides).toEqual([[OWN_COLOR_OVERRIDE]]);
    });

    test(`only the houses in the scene ${scene} have both a scale and a mesh`, () => {
        const scaled = sceneDocument(STREET, scene).entities.filter(({components}) => components[LocalScale.name] !== undefined && components[RenderMesh.name] !== undefined);
        expect(scaled.length).toBe(HOUSES);
    });
}

for (const [backend, start] of BACKENDS) {
    describe(`the 3D examples on ${backend}`, () => {
        for (const [example, scene] of SCENES) {
            test(`${example} runs and draws the scene ${scene}`, async () => {
                const run = await start(example, scene);
                run.runTicks(RUN_TICKS);
                expect([run.lastFrame() === undefined, activeScene(run)]).toEqual([false, scenePath(scene)]);
            }, RUN_TIMEOUT_MS);

            test(`the scene ${scene} of ${example} survives extreme numbers`, async () => {
                const run = await start(example, scene);
                run.runTicks(1);
                for (const [component, fields] of CHANGED_NUMBERS) {
                    const changed = componentsOf(run, component) as unknown as readonly Record<string, number>[];
                    for (const field of fields) {
                        const before = changed.map(values => values[field]);
                        for (const extreme of EXTREME_NUMBERS) {
                            for (const values of changed) values[field] = extreme;
                            hold(run, Key.Right, TICKS_WITH_CHANGE);
                            clickAt(run, HALF, HALF);
                        }
                        changed.forEach((values, index) => values[field] = before[index]);
                    }
                }
                run.runTicks(1);
                expect(run.lastFrame() === undefined).toBe(false);
            }, RUN_TIMEOUT_MS);
        }

        test("four houses have the colour of the prefab and one its own", async () => {
            const run = await start(STREET, "street");
            run.runTicks(1);
            const colors = componentsOf(run, RenderMesh, LocalScale).map(({color}) => color);
            expect([colors.filter(color => color === HOUSE_COLOR).length, colors.filter(color => color === OWN_COLOR).length]).toEqual([HOUSES - 1, 1]);
        }, RUN_TIMEOUT_MS);

        for (const [way, build] of [["a click", (run: AnyExampleRun) => clickAt(run, HALF, HALF)], ["Enter", (run: AnyExampleRun) => hold(run, Key.Enter, 1)], ["Space", (run: AnyExampleRun) => hold(run, Key.Space, 1)]] as const) {
            test(`${way} builds a house on the next lot, and on the first one again when all are used`, async () => {
                const run = await start(STREET, "street");
                run.runTicks(1);
                for (let built = 1; built <= LOTS; built++) {
                    build(run);
                    expect(new Set(housePlaces(run)).size).toBe(HOUSES + built);
                }
                const before = entitiesWith(run, LocalScale, RenderMesh), places = housePlaces(run);
                build(run);
                const after = entitiesWith(run, LocalScale, RenderMesh);
                expect([[...housePlaces(run)].sort(), after.filter(house => !before.includes(house)).length]).toEqual([[...places].sort(), 1]);
            }, RUN_TIMEOUT_MS);
        }

        test("without a prefab the builder builds nothing", async () => {
            const run = await start(STREET, "street");
            run.runTicks(1);
            componentsOf(run, Builder)[0].house = undefined;
            hold(run, Key.Enter, 1);
            expect(housePlaces(run).length).toBe(HOUSES);
        }, RUN_TIMEOUT_MS);

        test("the action nextScene changes to the night and back, and houses that were built stay", async () => {
            const run = await start(STREET, "street");
            run.runTicks(1);
            hold(run, Key.Enter, 1);
            for (const scene of ["night", "street"]) {
                hold(run, Key.N, 1);
                await runUntilScene(run, scene);
                expect([activeScene(run), new Set(housePlaces(run)).size, housePlaces(run).length]).toEqual([scenePath(scene), HOUSES + 1, HOUSES + 1]);
            }
        }, RUN_TIMEOUT_MS);

        test("the lamp stands still until it is moved with a click or a key", async () => {
            const run = await start(LIGHT, "lamp");
            run.runTicks(1);
            const [x, y, z] = lampPlace(run);
            run.runTicks(RUN_TICKS);
            expect(lampPlace(run)).toEqual([x, y, z]);
            clickAt(run, LEFT_OF_MIDDLE, BELOW_MIDDLE);
            const clicked = lampPlace(run);
            expect([clicked[0] < x, clicked[1], clicked[2] < z]).toEqual([true, y, true]);
            clickAt(run, HALF, BELOW_MIDDLE);
            expect([Math.abs(lampPlace(run)[0]) < NEAR_UNITS, Math.abs(lampPlace(run)[2] - clicked[2]) < NEAR_UNITS]).toEqual([true, true]);
            for (const [key, axis, sign] of [[Key.Right, 0, 1], [Key.A, 0, -1], [Key.Up, 2, 1], [Key.S, 2, -1]] as const) {
                const before = lampPlace(run)[axis];
                hold(run, key, KEY_TICKS);
                expect((lampPlace(run)[axis] - before) * sign).toBeGreaterThan(NEAR_UNITS);
            }
        }, RUN_TIMEOUT_MS);

        test("the lamp has the colour of its light", async () => {
            const run = await start(LIGHT, "lamp");
            run.runTicks(1);
            componentsOf(run, PointLight)[0].color = NEW_LIGHT_COLOR;
            run.runTicks(1);
            expect(componentsOf(run, RenderMesh, Lamp)[0].color).toBe(NEW_LIGHT_COLOR);
        }, RUN_TIMEOUT_MS);

        test("the height and the direction of the sun say where its light goes", async () => {
            const run = await start(LIGHT, "sun");
            run.runTicks(1);
            Object.assign(componentsOf(run, Sun)[0], LOW_SUN);
            run.runTicks(1);
            const [place] = componentsOf(run, LocalToWorld, Sun);
            const [across, up, away] = asFloat32Array(LocalToWorld.transformDirection(place.matrix, Vec3.alloc(0, 0, 1), Vec3.alloc()));
            expect([Math.abs(across - Math.cos(LOW_SUN_RADIANS)) < SAME_DIRECTION, Math.abs(up + Math.sin(LOW_SUN_RADIANS)) < SAME_DIRECTION, Math.abs(away) < SAME_DIRECTION]).toEqual([true, true, true]);
        }, RUN_TIMEOUT_MS);

        test("the things in the scene materials turn, and stop at a speed of 0", async () => {
            const run = await start(LIGHT, "materials");
            run.runTicks(1);
            const turns = () => componentsOf(run, LocalRotation, Turning).map(({y}) => y);
            const before = turns();
            run.runTicks(1);
            const after = turns();
            expect(after.every((turn, index) => turn !== before[index])).toBe(true);
            for (const turning of componentsOf(run, Turning)) turning.degreesPerSecond = 0;
            run.runTicks(1);
            const stopped = turns();
            run.runTicks(1);
            expect(turns()).toEqual(stopped);
        }, RUN_TIMEOUT_MS);
    });
}
