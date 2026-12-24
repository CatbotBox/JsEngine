import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {failureOf} from "../testing/promises";
import {sceneText} from "../testing/sceneDocuments";
import {System} from "../core/system";
import {World} from "../core/world";
import {AssetFiles} from "../project/assetFiles";
import type {ProjectAssetFile, ProjectAssetFiles} from "../project/assetFiles";
import {startGame} from "../project/startGame";
import type {ProjectHost, StartProject} from "../project/startGameTypes";
import type {RenderPassKind} from "../rendering/renderPasses";
import {hostedProjectWorld} from "./hostedProjectWorld";
import {HostedProject, HostedProjects, installHostedProjects} from "./hostedProjects";
import type {HostedProjectCode, HostedProjectOptions, HostedProjectTable} from "./hostedProjects";
import type {HostedWorldBackend} from "./hostedWorldRendering";

const DIRECTORY = "games/book";
const FLOCK = "examples/flock";
const TOWER = "examples/tower";
const START_SCENE = "scenes/main.scene.json";
const NEXT_SCENE = "scenes/next.scene.json";
const MISSING_SCENE = "scenes/missing.scene.json";
const START_FILE = "art/sheep.png";
const LATER_FILE = "art/dog.png";
const FILE_BYTES = 8;
const LISTED: readonly ProjectAssetFile[] = [
    {path: "guide.md", size: FILE_BYTES},
    {path: `${FLOCK}/${START_FILE}`, size: FILE_BYTES, startOf: FLOCK},
    {path: `${FLOCK}/${LATER_FILE}`, size: FILE_BYTES},
    {path: `${TOWER}/${START_FILE}`, size: FILE_BYTES, startOf: TOWER},
    {path: `${FLOCK}-two/${START_FILE}`, size: FILE_BYTES},
];

class FlockPass extends System {
    public static readonly renderPass: RenderPassKind = "sprites";

    public onUpdate(): void {
    }
}

class PixelsPass extends FlockPass {
}

class PixelsSystem extends System {
    public onUpdate(): void {
    }
}

class ParentFiles implements ProjectAssetFiles {
    public readonly fetched: string[] = [];

    public list(): readonly ProjectAssetFile[] {
        return LISTED;
    }

    public ensureLoaded(paths: readonly string[]): Promise<void> {
        this.fetched.push(...paths);
        return Promise.resolve();
    }

    public loadFetchingAsNeeded<T>(load: () => T): Promise<T> {
        return Promise.resolve(load());
    }
}

let platform: MemoryPlatform;
let parent: World;
let files: ParentFiles;
let preloaded: string[];
let loads: number;

const startFlock: StartProject = (world, {backendSystems = [], ...host} = {}) => startGame(world, {...host, schemas: [], systems: backendSystems, startScene: START_SCENE});

async function flockCode(): Promise<HostedProjectCode> {
    loads++;
    return {startProject: startFlock, passes: [FlockPass], backendSystems: [], hostSchemas: []};
}

const TABLE: HostedProjectTable = {backend: "cells", projects: {[FLOCK]: flockCode}};

function hostOf(settings: Partial<ProjectHost> = {}): ProjectHost {
    const preload = (paths: readonly string[]) => {
        preloaded.push(...paths);
        return Promise.resolve();
    };
    return {directory: DIRECTORY, files, preload, hostedProjects: TABLE, ...settings};
}

async function flockBackend(projects: HostedProjects, options?: HostedProjectOptions): Promise<HostedWorldBackend> {
    return await projects.backendsOf(FLOCK, options).cells!();
}

async function startFlockIn(child: World, options?: HostedProjectOptions): Promise<void> {
    const {start} = await flockBackend(parent.resources.get(HostedProjects), options);
    await start!(child);
}

beforeEach(() => {
    platform = new MemoryPlatform({files: {
        [`${DIRECTORY}/${FLOCK}/${START_SCENE}`]: sceneText({name: "Sheep", components: {}}),
        [`${DIRECTORY}/${FLOCK}/${NEXT_SCENE}`]: sceneText({name: "Dog", components: {}}),
    }});
    parent = new World({platform});
    files = new ParentFiles();
    preloaded = [];
    loads = 0;
});

describe("the projects a project hosts", () => {
    test("installing makes them a resource that loads no code until a view asks for a backend", async () => {
        installHostedProjects(parent, [FLOCK, TOWER], hostOf());
        const projects = parent.resources.get(HostedProjects);
        expect([projects.paths, Object.keys(projects.backendsOf(FLOCK)), loads]).toEqual([[FLOCK, TOWER], ["cells"], 0]);
        expect((await flockBackend(projects)).passes).toEqual([FlockPass]);
        expect(loads).toBe(1);
    });

    test("a folder that is not listed is refused by name, and a host without code offers no backend", () => {
        installHostedProjects(parent, [FLOCK], hostOf({hostedProjects: undefined}));
        const projects = parent.resources.get(HostedProjects);
        expect(projects.backendsOf(FLOCK)).toEqual({});
        expect(() => projects.backendsOf("plans")).toThrow(`"plans" is not a project this one can host; "projects" in jsengine.project.json lists ${FLOCK}`);
    });

    test("starting one fetches its start files, starts it in its own folder and gives its game to the outer project", async () => {
        installHostedProjects(parent, [FLOCK], hostOf());
        const child = hostedProjectWorld(parent);
        await startFlockIn(child);
        const {path, game} = child.resources.get(HostedProject);
        expect([path, game.startScene?.path, files.fetched]).toEqual([FLOCK, START_SCENE, [`${FLOCK}/${START_FILE}`]]);
        await game.scenes.prefetch(NEXT_SCENE);
        expect(preloaded.includes(`${FLOCK}/${NEXT_SCENE}`)).toBe(true);
        expect(parent.resources.tryGet(HostedProject)).toBeUndefined();
    });

    test("it can start with another of its scenes, and one that does not exist fails the start by name", async () => {
        installHostedProjects(parent, [FLOCK], hostOf());
        const child = hostedProjectWorld(parent);
        await startFlockIn(child, {startScene: NEXT_SCENE});
        expect(child.resources.get(HostedProject).game.startScene?.path).toBe(NEXT_SCENE);
        const failure = await failureOf(startFlockIn(hostedProjectWorld(parent), {startScene: MISSING_SCENE}));
        expect(failure.includes(MISSING_SCENE)).toBe(true);
    });

    test("further tables add the backends they are for, each with its own passes and systems", async () => {
        installHostedProjects(parent, [FLOCK, TOWER], hostOf());
        const projects = parent.resources.get(HostedProjects);
        const pixelsTable: HostedProjectTable = {backend: "pixels", projects: {[FLOCK]: async () => ({startProject: startFlock, passes: [PixelsPass], backendSystems: [PixelsSystem], hostSchemas: []})}};
        const backends = projects.backendsOf(FLOCK, {tables: [pixelsTable], startScene: NEXT_SCENE});
        expect([Object.keys(backends).sort(), projects.backendsOf(TOWER, {tables: [pixelsTable]}), loads]).toEqual([["cells", "pixels"], {}, 0]);
        const child = hostedProjectWorld(parent), {passes, start} = await backends.pixels!();
        await start!(child);
        expect([passes, child.tryGetSystem(PixelsSystem) !== undefined, child.resources.get(HostedProject).game.startScene?.path, loads]).toEqual([[PixelsPass], true, NEXT_SCENE, 0]);
    });

    test("its files are the outer project's below its folder, by their paths inside it", async () => {
        installHostedProjects(parent, [FLOCK], hostOf());
        const child = hostedProjectWorld(parent);
        await startFlockIn(child);
        const own = child.resources.get(AssetFiles).files;
        expect(own.list()).toEqual([{path: START_FILE, size: FILE_BYTES}, {path: LATER_FILE, size: FILE_BYTES}]);
        files.fetched.length = 0;
        await own.ensureLoaded([LATER_FILE]);
        expect(files.fetched).toEqual([`${FLOCK}/${LATER_FILE}`]);
    });

    test("a project that cannot start fails the start with its own error", async () => {
        installHostedProjects(parent, [FLOCK], hostOf({directory: "games/missing"}));
        const failure = await failureOf(startFlockIn(hostedProjectWorld(parent)));
        expect(failure.includes(START_SCENE)).toBe(true);
    });
});
