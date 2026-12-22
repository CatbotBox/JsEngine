import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {Resource, World} from "../../engine/core";
import {ComponentSchemaRegistry} from "../../engine/scene/componentSchemaRegistry";
import {resourceSchema} from "../../engine/scene/componentSchemaBuilder";
import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION} from "../../engine/scene/dataAssetDocument";
import {dataAssetsOf} from "../../engine/scene/dataAssets";
import {PreloadedFileSource} from "./preloadedFileSource";
import type {FetchedFile} from "./fetchedByteStreams";
import {FRAMES_SHOWN_BEFORE_READY, reloadProjectDataAssets, runProjectInWorker} from "./projectWorker";
import type {DataAssetReloadLog, WorkerProject} from "./projectWorker";
import {projectAssetManifestPath} from "./projectAssetManifest";
import type {ProjectAssetManifest} from "./projectAssetManifest";
import {FakeScope, INIT, nextTask} from "./worldWorkerTestFixtures";
import {PageConnection} from "./worldWorkerPlatform";
import {startGame} from "../../engine/project/startGame";
import type {PresentationBacklog} from "../../engine/platform/platform";
import {showProjectSplash} from "../../engine/project/splashScreen";
import {NO_SPLASH, SPLASH_DURATION_LIMITS_MS} from "../../engine/project/projectSplash";
import type {GameSplash} from "../../engine/project/startGameTypes";

const TUNING_PATH = "assets/tuning.asset.json";
const OTHER_PATH = "assets/other.asset.json";
const UNFETCHED_PATH = "assets/unfetched.asset.json";
const PROJECT_DIRECTORY = ".";
const SAVED_SPEED = 5;
const EDITED_SPEED = 9;
const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const LEVEL_PATH = "level.bin";
const LEVEL_TEXT = "level bytes";
const STUDIO_SPLASH: GameSplash = {settings: {text: "Studio", durationMs: SPLASH_DURATION_LIMITS_MS.max, skippable: false}, show: showProjectSplash};
const FRAME_WAIT_TASKS = 200;
const TASKS_WITHOUT_FRAMES = 20;
const READY_MESSAGE = "ready";
const STATUS_MESSAGE = "status";

class Tuning extends Resource {
    public static readonly schema = resourceSchema(Tuning, "Tuning").number("speed").build();
    public speed = 1;
}

function tuningText(fields: Record<string, unknown>): string {
    return JSON.stringify({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: "Tuning", fields});
}

function fetched(status: number, text = ""): FetchedFile {
    const bytes = new TextEncoder().encode(text);
    return {ok: status === HTTP_OK, status, arrayBuffer: async () => bytes.slice().buffer};
}

interface Setup {
    readonly served: Record<string, string>;
    readonly requested: string[];
    readonly files: PreloadedFileSource;
    readonly world: World;
    readonly tuning: Tuning;
}

async function setup(): Promise<Setup> {
    const served: Record<string, string> = {[TUNING_PATH]: tuningText({speed: SAVED_SPEED}), [OTHER_PATH]: tuningText({speed: SAVED_SPEED})};
    const requested: string[] = [];
    const files = new PreloadedFileSource({
        fetch: async url => {
            requested.push(url);
            const body = served[url];
            return body === undefined ? fetched(HTTP_NOT_FOUND) : fetched(HTTP_OK, body);
        },
    });
    await files.preload([TUNING_PATH, OTHER_PATH]);
    requested.length = 0;
    const world = new World({platform: new MemoryPlatform({fileSource: files})});
    const registry = new ComponentSchemaRegistry();
    registry.registerResourceClasses([Tuning]);
    const tuning = dataAssetsOf(world, registry).load(TUNING_PATH, Tuning);
    world.resources.insert(tuning);
    return {served, requested, files, world, tuning};
}

interface Logged extends DataAssetReloadLog {
    readonly infos: string[];
    readonly errors: string[];
}

function recordingLog(): Logged {
    const infos: string[] = [];
    const errors: string[] = [];
    return {infos, errors, info: text => infos.push(text), error: text => errors.push(text)};
}

describe("reloadProjectDataAssets (the game worker's in-place data asset apply)", () => {
    test("refetches the changed file and writes its values into the loaded resource, which holders keep", async () => {
        const {served, requested, files, world, tuning} = await setup();
        served[TUNING_PATH] = tuningText({speed: EDITED_SPEED});
        const logged = recordingLog();
        await reloadProjectDataAssets(world, files, PROJECT_DIRECTORY, [TUNING_PATH], logged);
        expect(tuning.speed).toBe(EDITED_SPEED);
        expect(world.resources.get(Tuning)).toBe(tuning);
        expect(requested).toEqual([TUNING_PATH]);
        expect([logged.infos, logged.errors]).toEqual([[`Reloaded the data asset ${TUNING_PATH}`], []]);
    });

    test("a fetched but unloaded asset is refetched without a reload; a never fetched one is left for its first load", async () => {
        const {served, requested, files, world} = await setup();
        served[OTHER_PATH] = tuningText({speed: EDITED_SPEED});
        served[UNFETCHED_PATH] = tuningText({speed: EDITED_SPEED});
        const logged = recordingLog();
        await reloadProjectDataAssets(world, files, PROJECT_DIRECTORY, [OTHER_PATH, UNFETCHED_PATH], logged);
        expect(requested).toEqual([OTHER_PATH]);
        expect(files.readText(OTHER_PATH)).toBe(served[OTHER_PATH]);
        expect(files.exists(UNFETCHED_PATH)).toBe(false);
        expect([logged.infos, logged.errors]).toEqual([[], []]);
    });

    test("an invalid edit is logged and the resource keeps its previous values", async () => {
        const {served, files, world, tuning} = await setup();
        served[TUNING_PATH] = tuningText({speed: EDITED_SPEED, unknownField: 1});
        const unknownField = recordingLog();
        await reloadProjectDataAssets(world, files, PROJECT_DIRECTORY, [TUNING_PATH], unknownField);
        served[TUNING_PATH] = "{not json";
        const broken = recordingLog();
        await reloadProjectDataAssets(world, files, PROJECT_DIRECTORY, [TUNING_PATH], broken);
        expect(tuning.speed).toBe(SAVED_SPEED);
        expect(unknownField.infos).toEqual([]);
        expect(unknownField.errors.length).toBe(1);
        expect(unknownField.errors[0].startsWith(`Could not reload the data asset ${TUNING_PATH}; the game keeps its previous values: `)).toBe(true);
        expect(unknownField.errors[0].includes("unknownField")).toBe(true);
        expect(broken.errors.length).toBe(1);
    });

    test("a deleted asset is logged as missing and keeps its values", async () => {
        const {served, files, world, tuning} = await setup();
        delete served[TUNING_PATH];
        const logged = recordingLog();
        await reloadProjectDataAssets(world, files, PROJECT_DIRECTORY, [TUNING_PATH], logged);
        expect(tuning.speed).toBe(SAVED_SPEED);
        expect(logged.errors.length).toBe(1);
        expect(logged.errors[0].includes("does not exist")).toBe(true);
    });

    test("a failed refetch is logged and nothing is reloaded", async () => {
        const world = new World({platform: new MemoryPlatform()});
        const logged = recordingLog();
        await reloadProjectDataAssets(world, {exists: () => true, refetch: async () => Promise.reject(new Error("offline"))}, PROJECT_DIRECTORY, [TUNING_PATH], logged);
        expect(logged.infos).toEqual([]);
        expect(logged.errors).toEqual([`Could not refetch the data assets ${TUNING_PATH}; the game keeps their previous values: offline`]);
    });
});

interface WorkerRig {
    readonly scope: FakeScope;
    readonly world: World;
    readonly running: Promise<void>;
    readonly preloadDone: () => boolean;
    finishPreload(): void;
}

async function workerRig(splash: GameSplash | typeof NO_SPLASH): Promise<WorkerRig> {
    const manifest: ProjectAssetManifest = {prefabs: [], files: [{path: LEVEL_PATH, size: LEVEL_TEXT.length, mtimeMs: 1}]};
    let finishPreload = (): void => undefined;
    const levelArrives = new Promise<void>(resolve => finishPreload = resolve);
    const files = new PreloadedFileSource({
        fetch: async url => {
            if (url === projectAssetManifestPath(PROJECT_DIRECTORY)) return fetched(HTTP_OK, JSON.stringify(manifest));
            await levelArrives;
            return fetched(HTTP_OK, LEVEL_TEXT);
        },
    });
    const scope = new FakeScope();
    const opening = PageConnection.open(scope, files);
    scope.send(INIT);
    const page = await opening;
    const world = new World({platform: page.platform});
    const project: WorkerProject = {
        directory: PROJECT_DIRECTORY,
        startProject: (game, host) => startGame(game, {...host, splash}),
        backendSystems: [],
        hostSchemas: [],
    };
    let preloadDone = false;
    void levelArrives.then(() => preloadDone = true);
    return {scope, world, running: runProjectInWorker(world, page, files, project), preloadDone: () => preloadDone, finishPreload};
}

async function firstFrame(world: World): Promise<void> {
    for (let task = 0; task < FRAME_WAIT_TASKS && world.time.frameCount === 0; task++) await nextTask();
}

class CountedPresenter implements PresentationBacklog {
    private readonly listeners = new Set<() => void>();

    public backlogged(): boolean {
        return false;
    }

    public onPresented(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    public present(frames: number): void {
        for (let frame = 0; frame < frames; frame++) {
            for (const listener of [...this.listeners]) listener();
        }
    }
}

function readyCount(scope: FakeScope): number {
    return scope.posted.filter(message => message.type === READY_MESSAGE).length;
}

function statusCount(scope: FakeScope): number {
    return scope.posted.filter(message => message.type === STATUS_MESSAGE).length;
}

describe("runProjectInWorker (the game worker's start)", () => {
    test("with a splash, frames run before the asset preload ends, and the status line gets no updates while the splash shows", async () => {
        const rig = await workerRig(STUDIO_SPLASH);
        await firstFrame(rig.world);
        expect([rig.world.time.frameCount > 0, rig.preloadDone()]).toEqual([true, false]);
        const statusesBeforeFrames = statusCount(rig.scope);
        expect(statusesBeforeFrames).toBeGreaterThan(0);
        rig.finishPreload();
        await rig.running;
        expect(statusCount(rig.scope)).toBe(statusesBeforeFrames);
        rig.world.pause();
    });

    test("the page hears ready once, after the game has started and shown its first frames", async () => {
        const rig = await workerRig(STUDIO_SPLASH);
        const presenter = new CountedPresenter();
        rig.world.presenterBacklogs.add(presenter);
        await firstFrame(rig.world);
        presenter.present(FRAMES_SHOWN_BEFORE_READY);
        expect(readyCount(rig.scope)).toBe(0);
        rig.finishPreload();
        await rig.running;
        presenter.present(FRAMES_SHOWN_BEFORE_READY - 1);
        expect(readyCount(rig.scope)).toBe(0);
        presenter.present(FRAMES_SHOWN_BEFORE_READY);
        expect(readyCount(rig.scope)).toBe(1);
        rig.world.pause();
    });

    test("without a splash, the loop starts only once the asset preload has ended", async () => {
        const rig = await workerRig(NO_SPLASH);
        for (let task = 0; task < TASKS_WITHOUT_FRAMES; task++) await nextTask();
        expect(rig.world.time.frameCount).toBe(0);
        rig.finishPreload();
        await rig.running;
        await firstFrame(rig.world);
        expect(rig.world.time.frameCount > 0).toBe(true);
        rig.world.pause();
    });
});
