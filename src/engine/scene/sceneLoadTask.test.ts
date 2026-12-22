import {beforeEach, describe, expect, test} from "../testing/harness";
import {consoleErrorsDuring} from "../testing/consoleErrors";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {createSystems} from "../core/createSystems";
import type {Entity} from "../core/entity";
import {EntityCommandBuffer} from "../core/entityCommandBuffer";
import {World} from "../core/world";
import {FREE_RUNNING} from "../tasks/runOptions";
import {startTask} from "../tasks/startTask";
import type {TaskContext} from "../tasks/taskComponent";
import {TASK_SYSTEMS} from "../tasks/taskSystems";
import {LocalPosition} from "../translation/localPosition";
import {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import {registerEngineComponentSchemas} from "./engineComponentSchemas";
import {FIRST_SCENE_ENTITY_ID, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "./sceneDocument";
import {sceneEntitiesInCreationOrder} from "./sceneEntityRows";
import {SceneLoader} from "./sceneLoader";
import {sceneLoadInProgress, SceneLoadTask, startSceneLoad} from "./sceneLoadTask";
import {SceneManager} from "./sceneManager";
import type {PreparedScene, SceneHandle} from "./sceneManager";

const TITLE_PATH = "scenes/title.scene.json";
const LEVEL_PATH = "scenes/level.scene.json";
const BONUS_PATH = "scenes/bonus.scene.json";
const MISSING_PATH = "scenes/missing.scene.json";

class SignalRecordingSceneLoad extends SceneLoadTask {
    public readonly signals: AbortSignal[] = [];

    public override run(context: TaskContext<PreparedScene>): Promise<PreparedScene> {
        this.signals.push(context.signal);
        return super.run(context);
    }
}

let world: World;
let scenes: SceneManager;
let held: {readonly paths: readonly string[], readonly release: () => void}[];
let holding: boolean;
let abortedPreloads: string[];

function sceneText(...names: readonly string[]): string {
    return JSON.stringify({
        format: SCENE_DOCUMENT_FORMAT,
        version: SCENE_DOCUMENT_VERSION,
        entities: names.map((name, index) => ({id: index + FIRST_SCENE_ENTITY_ID, name, enabled: true, components: {LocalPosition: {xyz: [0, 0, 0]}}})),
    });
}

beforeEach(() => {
    held = [];
    holding = true;
    abortedPreloads = [];
    world = new World({
        platform: new MemoryPlatform({
            files: {
                [TITLE_PATH]: sceneText("Title", "Door"),
                [LEVEL_PATH]: sceneText("Level"),
                [BONUS_PATH]: sceneText("Bonus"),
            },
        }),
    });
    createSystems(world, TASK_SYSTEMS);
    const registry = new ComponentSchemaRegistry();
    registerEngineComponentSchemas(registry);
    scenes = new SceneManager(world, registry, {
        preload: paths => holding ? new Promise<void>(release => held.push({paths, release})) : Promise.resolve(),
    });
});

function namesInWorld(): (string | undefined)[] {
    return sceneEntitiesInCreationOrder(world).map(entity => world.entityManager.nameOf(entity));
}

function entityNamed(name: string): Entity {
    return sceneEntitiesInCreationOrder(world).find(entity => world.entityManager.nameOf(entity) === name)!;
}

function settled(): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, 0));
}

async function releaseHeldPreloads(): Promise<void> {
    holding = false;
    for (const preload of held.splice(0)) preload.release();
    await settled();
}

async function loadedTitle(): Promise<SceneHandle> {
    holding = false;
    const handle = scenes.loadPrepared(await scenes.prepare(TITLE_PATH)).handle;
    holding = true;
    return handle;
}

describe("preparing and loading a scene in two steps", () => {
    test("prepare preloads the scene file and then its assets, loading nothing, and loadPrepared loads it under its path", async () => {
        holding = false;
        const prepared = await scenes.prepare(LEVEL_PATH);
        expect([prepared.path, namesInWorld(), scenes.loaded()]).toEqual([LEVEL_PATH, [], []]);
        const loaded = scenes.loadPrepared(prepared, {mode: "additive"});
        expect([loaded.handle.path, loaded.mode, namesInWorld()]).toEqual([LEVEL_PATH, "additive", ["Level"]]);
        expect(scenes.active()).toBe(loaded.handle);
    });

    test("prepare stops with the signal's reason once it is aborted while the file or its assets preload", async () => {
        const controller = new AbortController();
        const preparing = scenes.prepare(LEVEL_PATH, controller.signal).catch((error: unknown) => error);
        controller.abort(new Error("no longer wanted"));
        await releaseHeldPreloads();
        expect(((await preparing) as Error).message).toBe("no longer wanted");
        expect(namesInWorld()).toEqual([]);
    });
});

describe("SceneLoadTask", () => {
    test("preloads its scene file as soon as it starts and loads the scene at the start of the tick after its preloads finish", async () => {
        const owner = world.entityManager.createEntity("flow");
        const task = startSceneLoad(world, world.entityManager, owner, LEVEL_PATH);
        expect([sceneLoadInProgress(world, owner), held.map(preload => preload.paths)]).toEqual([true, [[LEVEL_PATH]]]);
        await releaseHeldPreloads();
        expect(namesInWorld()).toEqual(["flow"]);
        world.stepSimulation();
        expect([task.state, namesInWorld(), scenes.active()?.path, sceneLoadInProgress(world, owner)]).toEqual(["done", ["flow", "Level"], LEVEL_PATH, false]);
    });

    test("a load started by an entity of a scene that is unloaded before the load finishes never loads, and its preloads are told to stop", async () => {
        const title = await loadedTitle();
        const door = entityNamed("Door");
        const task = new SignalRecordingSceneLoad(world.resources.get(SceneLoader), LEVEL_PATH, {mode: "additive"});
        startTask(world, world.entityManager, door, task, FREE_RUNNING);
        expect(task.signals.map(signal => signal.aborted)).toEqual([false]);
        scenes.unload(title);
        expect(task.signals.map(signal => signal.aborted)).toEqual([true]);
        await releaseHeldPreloads();
        world.stepSimulation();
        world.stepSimulation();
        expect([namesInWorld(), scenes.loaded()]).toEqual([[], []]);
    });

    test("a newer load on the same entity cancels the older one, so only the newest scene loads", async () => {
        const owner = world.entityManager.createEntity("flow");
        const older = startSceneLoad(world, world.entityManager, owner, LEVEL_PATH);
        const newer = startSceneLoad(world, world.entityManager, owner, BONUS_PATH);
        await releaseHeldPreloads();
        world.stepSimulation();
        expect([older.state, newer.state, namesInWorld()]).toEqual(["running", "done", ["flow", "Bonus"]]);
    });

    test("a single load started by an entity of the scene it replaces finishes, though it deletes its own entity", async () => {
        await loadedTitle();
        const door = entityNamed("Door");
        const task = startSceneLoad(world, world.entityManager, door, LEVEL_PATH);
        await releaseHeldPreloads();
        world.stepSimulation();
        expect([task.state, namesInWorld(), world.entityManager.exists(door)]).toEqual(["done", ["Level"], false]);
    });

    test("a load recorded in a command buffer starts once the buffer plays back", async () => {
        const owner = world.entityManager.createEntity("flow", [new LocalPosition()]);
        const buffer = new EntityCommandBuffer();
        startSceneLoad(world, buffer, owner, LEVEL_PATH);
        expect(sceneLoadInProgress(world, owner)).toBe(false);
        buffer.playback(world.entityManager);
        expect(sceneLoadInProgress(world, owner)).toBe(true);
    });

    test("a scene file that cannot be read fails the load and reports it", async () => {
        holding = false;
        const owner = world.entityManager.createEntity("flow");
        const task = startSceneLoad(world, world.entityManager, owner, MISSING_PATH);
        await settled();
        const errors = consoleErrorsDuring(() => world.stepSimulation());
        expect([task.state, errors.length, namesInWorld()]).toEqual(["failed", 1, ["flow"]]);
        expect(errors[0].startsWith(`SceneLoadTask on "flow" (entity ${owner}) failed`)).toBe(true);
        expect(String(task.error).includes(MISSING_PATH)).toBe(true);
    });
});
