import {beforeEach, describe, expect, test} from "../testing/harness";
import {consoleMessagesDuring} from "../testing/consoleCapture";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {nextTask} from "../testing/promises";
import {sceneText} from "../testing/sceneDocuments";
import {engineRegistry} from "../testing/engineRegistry";
import {createSystems} from "../core/createSystems";
import type {Entity} from "../core/entity";
import {World} from "../core/world";
import {FREE_RUNNING} from "../tasks/runOptions";
import {startTask} from "../tasks/startTask";
import type {TaskContext} from "../tasks/taskComponent";
import {TASK_SYSTEMS} from "../tasks/taskSystems";
import {sceneEntitiesInCreationOrder} from "./sceneEntityRows";
import {SceneLoader} from "./sceneLoader";
import {sceneLoadInProgress, SceneLoadTask, startSceneLoad} from "./sceneLoadTask";
import {SceneManager} from "./sceneManager";
import type {PreparedScene, SceneHandle} from "./sceneManager";

const TITLE_PATH = "scenes/title.scene.json";
const LEVEL_PATH = "scenes/level.scene.json";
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

beforeEach(() => {
    held = [];
    holding = true;
    world = new World({
        platform: new MemoryPlatform({
            files: {
                [TITLE_PATH]: sceneText({name: "Title"}, {name: "Door"}),
                [LEVEL_PATH]: sceneText({name: "Level"}),
            },
        }),
    });
    createSystems(world, TASK_SYSTEMS);
    scenes = new SceneManager(world, engineRegistry(), {
        preload: paths => holding ? new Promise<void>(release => held.push({paths, release})) : Promise.resolve(),
    });
});

function namesInWorld(): (string | undefined)[] {
    return sceneEntitiesInCreationOrder(world).map(entity => world.entityManager.nameOf(entity));
}

function entityNamed(name: string): Entity {
    return sceneEntitiesInCreationOrder(world).find(entity => world.entityManager.nameOf(entity) === name)!;
}

async function releaseHeldPreloads(): Promise<void> {
    holding = false;
    for (const preload of held.splice(0)) preload.release();
    await nextTask();
}

async function loadedTitle(): Promise<SceneHandle> {
    holding = false;
    const handle = scenes.loadPrepared(await scenes.prepare(TITLE_PATH)).handle;
    holding = true;
    return handle;
}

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

    test("a single load started by an entity of the scene it replaces finishes, though it deletes its own entity", async () => {
        await loadedTitle();
        const door = entityNamed("Door");
        const task = startSceneLoad(world, world.entityManager, door, LEVEL_PATH);
        await releaseHeldPreloads();
        world.stepSimulation();
        expect([task.state, namesInWorld(), world.entityManager.exists(door)]).toEqual(["done", ["Level"], false]);
    });

    test("a scene file that cannot be read fails the load and reports it", async () => {
        holding = false;
        const owner = world.entityManager.createEntity("flow");
        const task = startSceneLoad(world, world.entityManager, owner, MISSING_PATH);
        await nextTask();
        const errors = consoleMessagesDuring("error", () => world.stepSimulation());
        expect([task.state, errors.length, namesInWorld()]).toEqual(["failed", 1, ["flow"]]);
        expect(errors[0].startsWith(`SceneLoadTask on "flow" (entity ${owner}) failed`)).toBe(true);
        expect(String(task.error).includes(MISSING_PATH)).toBe(true);
    });
});
