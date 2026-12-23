import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {Resource, World} from "../../engine/core";
import {ComponentSchemaRegistry} from "../../engine/scene/componentSchemaRegistry";
import {resourceSchema} from "../../engine/scene/componentSchemaBuilder";
import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION} from "../../engine/scene/dataAssetDocument";
import {dataAssetsOf} from "../../engine/scene/dataAssets";
import type {PreloadedFileSource} from "./preloadedFileSource";
import {FakeSite} from "./testing/servedFiles";
import {FRAMES_SHOWN_BEFORE_READY, reloadProjectDataAssets, runProjectInWorker} from "./projectWorker";
import type {DataAssetReloadLog, WorkerProject} from "./projectWorker";
import {projectAssetManifestPath} from "./projectAssetManifest";
import type {ProjectAssetManifest} from "./projectAssetManifest";
import {FakeScope, nextTask, openConnection} from "./worldWorkerTestFixtures";
import {startGame} from "../../engine/project/startGame";
import {ScriptedBacklog} from "../../engine/testing/scriptedBacklog";
import {showProjectSplash} from "../../engine/project/splashScreen";
import {NO_SPLASH, SPLASH_DURATION_LIMITS_MS} from "../../engine/project/projectSplash";
import type {GameSplash} from "../../engine/project/startGameTypes";

const TUNING_PATH = "assets/tuning.asset.json";
const OTHER_PATH = "assets/other.asset.json";
const UNFETCHED_PATH = "assets/unfetched.asset.json";
const PROJECT_DIRECTORY = ".";
const SAVED_SPEED = 5;
const EDITED_SPEED = 9;
const LEVEL_PATH = "level.bin";
const LEVEL_TEXT = "level bytes";
const STUDIO_SPLASH: GameSplash = {settings: {text: "Studio", durationMs: SPLASH_DURATION_LIMITS_MS.max, skippable: false}, show: showProjectSplash};
const FRAME_WAIT_TASKS = 200;
const TASKS_WITHOUT_FRAMES = 20;

class Tuning extends Resource {
    public static readonly schema = resourceSchema(Tuning, "Tuning").number("speed").build();
    public speed = 1;
}

function tuningText(fields: Record<string, unknown>): string {
    return JSON.stringify({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: "Tuning", fields});
}

interface Setup {
    readonly site: FakeSite;
    readonly files: PreloadedFileSource;
    readonly world: World;
    readonly tuning: Tuning;
}

async function setup(): Promise<Setup> {
    const site = new FakeSite({[TUNING_PATH]: tuningText({speed: SAVED_SPEED}), [OTHER_PATH]: tuningText({speed: SAVED_SPEED})}), files = site.fileSource();
    await files.preload([TUNING_PATH, OTHER_PATH]);
    site.requested.length = 0;
    const world = new World({platform: new MemoryPlatform({fileSource: files})}), registry = new ComponentSchemaRegistry();
    registry.registerResourceClasses([Tuning]);
    return {site, files, world, tuning: dataAssetsOf(world, registry).load(TUNING_PATH, Tuning)};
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
        const {site, files, world, tuning} = await setup(), logged = recordingLog();
        site.served[TUNING_PATH] = tuningText({speed: EDITED_SPEED});
        await reloadProjectDataAssets(world, files, PROJECT_DIRECTORY, [TUNING_PATH], logged);
        expect([tuning.speed, site.requested, logged.infos, logged.errors]).toEqual([EDITED_SPEED, [TUNING_PATH], [`Reloaded the data asset ${TUNING_PATH}`], []]);
    });

    test("a fetched but unloaded asset is refetched without a reload; a never fetched one is left for its first load", async () => {
        const {site, files, world} = await setup(), logged = recordingLog(), edited = tuningText({speed: EDITED_SPEED});
        Object.assign(site.served, {[OTHER_PATH]: edited, [UNFETCHED_PATH]: edited});
        await reloadProjectDataAssets(world, files, PROJECT_DIRECTORY, [OTHER_PATH, UNFETCHED_PATH], logged);
        expect([site.requested, files.readText(OTHER_PATH), files.exists(UNFETCHED_PATH), logged.infos, logged.errors]).toEqual([[OTHER_PATH], edited, false, [], []]);
    });

    test("an invalid edit, a deleted asset or a failed refetch is logged and the resource keeps its previous values", async () => {
        const cases: [edit: (site: FakeSite) => void, logStart: string, reason: string][] = [
            [({served}) => served[TUNING_PATH] = tuningText({speed: EDITED_SPEED, unknownField: 1}), "Could not reload the data asset", "unknownField"],
            [({served}) => served[TUNING_PATH] = "{not json", "Could not reload the data asset", ""],
            [({served}) => delete served[TUNING_PATH], "Could not reload the data asset", "does not exist"],
            [({failures}) => failures.set(TUNING_PATH, 500), "Could not refetch the data assets", "HTTP 500"],
        ];
        for (const [edit, logStart, reason] of cases) {
            const {site, files, world, tuning} = await setup(), {infos, errors, ...log} = recordingLog();
            edit(site);
            await reloadProjectDataAssets(world, files, PROJECT_DIRECTORY, [TUNING_PATH], log);
            expect([tuning.speed, infos, errors.length]).toEqual([SAVED_SPEED, [], 1]);
            expect([errors[0].startsWith(`${logStart} ${TUNING_PATH}; the game keeps `), errors[0].includes(reason)]).toEqual([true, true]);
        }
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
    const site = new FakeSite({[projectAssetManifestPath(PROJECT_DIRECTORY)]: JSON.stringify(manifest), [LEVEL_PATH]: LEVEL_TEXT});
    const finishPreload = site.hold(LEVEL_PATH), files = site.fileSource();
    const scope = new FakeScope();
    const page = await openConnection(scope, files);
    const world = new World({platform: page.platform});
    const project: WorkerProject = {
        directory: PROJECT_DIRECTORY,
        startProject: (game, host) => startGame(game, {...host, splash}),
        backendSystems: [],
        hostSchemas: [],
    };
    return {scope, world, running: runProjectInWorker(world, page, files, project), preloadDone: () => !files.isPending(LEVEL_PATH), finishPreload};
}

async function firstFrame(world: World): Promise<void> {
    for (let task = 0; task < FRAME_WAIT_TASKS && world.time.frameCount === 0; task++) await nextTask();
}

function postedCount(scope: FakeScope, type: "ready" | "status"): number {
    return scope.posted.filter(message => message.type === type).length;
}

describe("runProjectInWorker (the game worker's start)", () => {
    test("with a splash, frames run before the asset preload ends, and the status line gets no updates while the splash shows", async () => {
        const rig = await workerRig(STUDIO_SPLASH);
        await firstFrame(rig.world);
        expect([rig.world.time.frameCount > 0, rig.preloadDone()]).toEqual([true, false]);
        const statusesBeforeFrames = postedCount(rig.scope, "status");
        expect(statusesBeforeFrames).toBeGreaterThan(0);
        rig.finishPreload();
        await rig.running;
        expect(postedCount(rig.scope, "status")).toBe(statusesBeforeFrames);
        rig.world.pause();
    });

    test("the page hears ready once, after the game has started and shown its first frames", async () => {
        const rig = await workerRig(STUDIO_SPLASH);
        const presenter = new ScriptedBacklog(), present = (frames: number) => Array.from({length: frames}, () => presenter.present());
        rig.world.presenterBacklogs.add(presenter);
        await firstFrame(rig.world);
        present(FRAMES_SHOWN_BEFORE_READY);
        expect(postedCount(rig.scope, "ready")).toBe(0);
        rig.finishPreload();
        await rig.running;
        present(FRAMES_SHOWN_BEFORE_READY - 1);
        expect(postedCount(rig.scope, "ready")).toBe(0);
        present(FRAMES_SHOWN_BEFORE_READY);
        expect(postedCount(rig.scope, "ready")).toBe(1);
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
