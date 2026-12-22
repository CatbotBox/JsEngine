import {beforeEach, consoleMessagesDuring, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, EntityQuery, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {runningTasksOf, TASK_SYSTEMS, TaskLimits} from "@jsengine/engine/tasks";
import {destroyWithDescendants} from "@jsengine/engine/translation";
import {CatalogModel} from "./modelCatalog";
import type {Demo3dModelFiles, ModelLoadProgressListener} from "./modelCatalog";
import {modelDownloadsIn, startModelDownload} from "./modelDownloads";
import {MAX_MODEL_DOWNLOADS, ModelDownloadTask} from "./modelDownloadTask";

const LOADED_BYTES = 5;
const TOTAL_BYTES = 10;
const FAILURE = "the model file is missing";
const LOADS_ON_DEMAND = true;

interface HeldFetch {
    readonly path: string;
    readonly onProgress: ModelLoadProgressListener;

    resolve(): void;

    reject(error: unknown): void;
}

class HeldModelFiles implements Demo3dModelFiles {
    public readonly fetches: HeldFetch[] = [];

    public ready(): boolean {
        return false;
    }

    public fetch(prefab: PrefabAsset, onProgress: ModelLoadProgressListener): Promise<void> {
        return new Promise<void>((resolve, reject) => this.fetches.push({path: prefab.sourcePath, onProgress, resolve, reject}));
    }

    public get last(): HeldFetch {
        return this.fetches[this.fetches.length - 1];
    }
}

function settled(): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, 0));
}

function catalogModel(name: string): CatalogModel {
    return new CatalogModel({sourcePath: `prefabs/${name}.prefab.json`} as PrefabAsset, name, LOADS_ON_DEMAND);
}

let world: World;
let files: HeldModelFiles;
let grid: Entity;

beforeEach(() => {
    world = new World({platform: new MemoryPlatform()});
    createSystems(world, TASK_SYSTEMS);
    files = new HeldModelFiles();
    grid = world.entityManager.createEntity("Model Grid");
});

describe("model downloads", () => {
    test("a download runs on an entity under the grid, publishes its progress and is done once the model is fetched", async () => {
        const task = startModelDownload(world, grid, catalogModel("fox"), files, undefined);
        expect([task.state, files.last.path]).toEqual(["running", "prefabs/fox.prefab.json"]);
        files.last.onProgress(LOADED_BYTES, TOTAL_BYTES);
        await settled();
        world.stepSimulation();
        expect([task.state, task.progress]).toEqual(["running", {loadedBytes: LOADED_BYTES, totalBytes: TOTAL_BYTES}]);
        files.last.resolve();
        await settled();
        world.stepSimulation();
        expect([task.state, task.progress]).toEqual(["done", {loadedBytes: LOADED_BYTES, totalBytes: TOTAL_BYTES}]);
    });

    test("deleting the grid cancels its downloads and drops a fetch that lands afterwards", async () => {
        const task = startModelDownload(world, grid, catalogModel("fox"), files, undefined);
        destroyWithDescendants(world, world.entityManager, grid);
        expect(runningTasksOf(world).registeredCount).toBe(0);
        files.last.onProgress(LOADED_BYTES, TOTAL_BYTES);
        files.last.resolve();
        await settled();
        world.stepSimulation();
        expect([task.state, task.result, world.enabledEntityCount]).toEqual(["running", undefined, 0]);
    });

    test("a failed download is failed with its error and reported once, and downloading it again reuses its entity", async () => {
        const model = catalogModel("fox");
        const failed = startModelDownload(world, grid, model, files, undefined);
        files.last.reject(new Error(FAILURE));
        await settled();
        const errors = consoleMessagesDuring("error", () => world.stepSimulation());
        expect([failed.state, (failed.error as Error).message]).toEqual(["failed", FAILURE]);
        expect(errors.length).toBe(1);
        expect([errors[0].startsWith(`ModelDownloadTask on "fox download"`), errors[0].includes(FAILURE)]).toEqual([true, true]);
        const [download] = modelDownloadsIn(world, new EntityQuery(world, [ModelDownloadTask]));
        expect([download.task.state, download.task.prefab.sourcePath]).toEqual(["failed", model.prefab.sourcePath]);
        const retried = startModelDownload(world, grid, model, files, download);
        expect([retried.state, files.fetches.length]).toEqual(["running", 2]);
        const downloads = modelDownloadsIn(world, new EntityQuery(world, [ModelDownloadTask]));
        expect(downloads.map(({entity, task}) => [entity, task.state])).toEqual([[download.entity, "running"]]);
    });

    test("with the demo's limit, downloads past the limit wait and start as earlier ones finish", async () => {
        world.resources.getOrCreate(TaskLimits).limit(ModelDownloadTask, MAX_MODEL_DOWNLOADS);
        const tasks = Array.from({length: MAX_MODEL_DOWNLOADS + 1}, (_, index) => startModelDownload(world, grid, catalogModel(`model ${index}`), files, undefined));
        expect(tasks.map(task => task.state)).toEqual([...Array.from({length: MAX_MODEL_DOWNLOADS}, () => "running"), "queued"]);
        files.fetches[0].resolve();
        await settled();
        world.stepSimulation();
        expect([tasks[0].state, tasks[MAX_MODEL_DOWNLOADS].state, files.fetches.length]).toEqual(["done", "running", MAX_MODEL_DOWNLOADS + 1]);
    });
});
