import {describe, expect, test} from "../../engine/testing/harness";
import type {GameTarget} from "../project/editorSettings";
import type {ProjectEntry, ProjectFileSystem} from "../project/projectFileSystem";
import {PROJECT_FILES_MESSAGE_TYPE} from "../project/projectFilesProtocol";
import {FakeProjectWorker} from "./fakeProjectWorker";
import {HEADLESS_CELL_SURFACE, HEADLESS_PIXEL_SURFACE, ProjectWorldWorker} from "./projectWorldWorker";
import type {ProjectWorldWorkerStart} from "./projectWorldWorker";

const WORKER_URL = "/__project/p1/worker.js?v=1";
const ENTITY_COUNT = 4;
const SCENE_PATH = "scenes/main.scene.json";
const SCENE_ENTRY: ProjectEntry = {path: SCENE_PATH, kind: "file", size: 2, mtimeMs: 1};
const WEB_PIXELS: GameTarget = {target: "web", backend: "pixels"};
const TERMINAL_CELLS: GameTarget = {target: "terminal", backend: "cells"};
const WEB_GPU: GameTarget = {target: "web", backend: "gpu"};

function nextTask(): Promise<void> {
    return new Promise(done => setTimeout(done, 0));
}

function oneFileProject(): ProjectFileSystem {
    const unsupported = () => Promise.reject(new Error("read-only test project"));
    return {
        rootLabel: "project",
        list: async () => [SCENE_ENTRY],
        read: async () => new TextEncoder().encode("{}"),
        readText: async () => "{}",
        write: unsupported,
        remove: unsupported,
        rename: unsupported,
        makeDirectory: unsupported,
        onChange: () => () => undefined,
    };
}

interface Started {
    readonly spawned: readonly FakeProjectWorker[];
    readonly worker: FakeProjectWorker;
    readonly failures: string[];
    readonly starting: Promise<ProjectWorldWorker>;
}

function startWorld(gameTarget: GameTarget = WEB_PIXELS): Started {
    const spawned: FakeProjectWorker[] = [];
    const failures: string[] = [];
    const start: ProjectWorldWorkerStart = {
        workerUrl: WORKER_URL,
        gameTarget,
        files: oneFileProject(),
        spawnWorker: url => {
            const worker = new FakeProjectWorker(url, ENTITY_COUNT);
            spawned.push(worker);
            return worker;
        },
        onFailed: (_world, text) => failures.push(text),
    };
    const starting = ProjectWorldWorker.start(start);
    return {spawned, worker: spawned[0], failures, starting};
}

async function rejectionOf(promise: Promise<unknown>): Promise<Error> {
    try {
        await promise;
    } catch (error) {
        return error as Error;
    }
    throw new Error("expected the promise to reject");
}

describe("ProjectWorldWorker (an edited project's editor worker without a display)", () => {
    test("spawns the build's worker, sends init with a surface of the build's backend, serves its files and answers once it is ready", async () => {
        const {worker, starting} = startWorld();
        expect(worker.url).toBe(WORKER_URL);
        expect(worker.posted).toEqual([{type: "init", surface: HEADLESS_PIXEL_SURFACE}]);
        await nextTask();
        expect(worker.posted).toEqual([
            {type: "init", surface: HEADLESS_PIXEL_SURFACE},
            {type: PROJECT_FILES_MESSAGE_TYPE, kind: "listing", files: [{path: SCENE_PATH, size: SCENE_ENTRY.size, mtimeMs: SCENE_ENTRY.mtimeMs}]},
        ]);
        worker.ready();
        const world = await starting;
        expect((await world.client.request({op: "listEntities"})).entities.length).toBe(ENTITY_COUNT);
        world.dispose();
        expect(worker.terminated).toBe(true);
    });

    test("a cells build gets a cell surface, a gpu build is refused before any worker starts", async () => {
        const cells = startWorld(TERMINAL_CELLS);
        expect(cells.worker.posted[0]).toEqual({type: "init", surface: HEADLESS_CELL_SURFACE});
        cells.worker.ready();
        (await cells.starting).dispose();
        const gpu = startWorld(WEB_GPU);
        expect((await rejectionOf(gpu.starting)).message).toBe("the editor app has no surface for the gpu backend yet");
        expect(gpu.spawned.length).toBe(0);
    });

    test("an error before ready rejects the start and terminates the worker; later failures go to onFailed until disposed", async () => {
        const broken = startWorld();
        broken.worker.send({type: "error", message: "entry demo/game.ts does not export startProject"});
        expect((await rejectionOf(broken.starting)).message).toBe("entry demo/game.ts does not export startProject");
        expect(broken.worker.terminated).toBe(true);
        const crashed = startWorld();
        crashed.worker.fail("worker script failed to load");
        expect((await rejectionOf(crashed.starting)).message).toBe("worker script failed to load");
        const running = startWorld();
        running.worker.ready();
        const world = await running.starting;
        running.worker.fail("uncaught in a system");
        running.worker.send({type: "quit"});
        expect(running.failures).toEqual(["uncaught in a system", "the game quit"]);
        world.dispose();
        running.worker.fail("after dispose");
        expect(running.failures.length).toBe(2);
    });
});
