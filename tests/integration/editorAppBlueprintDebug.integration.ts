import {cpSync, mkdirSync, mkdtempSync, rmSync} from "fs";
import {basename, join, resolve} from "path";
import {createProjectServer} from "../../src/editor/desktop";
import type {ProjectServer} from "../../src/editor/desktop";
import {PAUSED_AT_PREFIX, TRACING_PREFIX} from "../../src/editor/app/scripts/blueprintDebugging";
import {nodeBoxesOf} from "../../src/editor/app/scripts/blueprintNodeBoxes";
import {BlueprintViewTestWorld} from "../../src/editor/app/scripts/blueprintViewTestHarness";
import type {EditorBlueprintTraceEvent} from "../../src/editor/editorProtocol";
import type {BlueprintPoint} from "../../src/editor/model/blueprints";
import type {EditorWorkspace} from "../../src/editor/model/editorWorkspace";
import type {ProjectWorker} from "../../src/editor/model/projectWorker";
import {ProjectWorldSession} from "../../src/editor/model/projectWorldSession";
import type {HttpRequestInit, HttpResponseLike} from "../../src/editor/project/httpFetch";
import {PROJECT_API_PREFIX} from "../../src/editor/project/projectServerApi";
import type {StreamingResponse} from "../../src/editor/project/serverEvents";
import {EntityQuery} from "../../src/engine/core";
import type {Entity} from "../../src/engine/core";
import {Key, NO_MODIFIERS, PointerButton} from "../../src/engine/input";
import {HALF} from "../../src/engine/math";
import {MemoryPlatform} from "../../src/engine/testing";
import {UiText} from "../../src/engine/ui";

const ROOT = resolve(__dirname, "..", "..");
const DIST_FLAG = "--dist";
const SERVER_ORIGIN = "http://localhost";
const SOURCE_PROJECT = join(ROOT, "tests", "support", "blueprintProject");
const FIXTURE_PARENT = join(ROOT, "dist");
const FIXTURE_PREFIX = "editorAppBlueprintDebug-";
const FIXTURE_REMOVAL_RETRIES = 5;
const SKIPPED_FOLDERS: ReadonlySet<string> = new Set(["generated", ".jsengine"]);
const MODULE_WORKER: WorkerOptions = {type: "module"};
const PROJECT_ID_SEGMENT = 0;
const PROJECT_WORLD_BACKEND = "pixels";
const START_SCENE = "scenes/main.scene.json";
const GRAPH_PATH = "blueprints/mover.blueprint.json";
const GRAPH = "Mover";
const FIRST_OWNER = "Moving";
const OTHER_OWNER = "Idle";
const BREAKPOINT_NODE = "advance";
const SUM_NODE = "sum";
const SUM_PIN = "result";
const VALUE_TEXT_NAME = "blueprintNode.value";
const LOADED_LINE = /^info: Loaded (.+): (\d+) entities$/;
const LOAD_TIMEOUT_MS = 180_000;
const REPORT_TIMEOUT_MS = 60_000;
const PLAY_TIMEOUT_MS = 30_000;
const POLL_INTERVAL_MS = 20;
const ONE_TICK = 1;
const NO_RUNS = 0;

function log(message: string): void {
    process.stdout.write(message + "\n");
}

let failures = 0;
function expect(condition: boolean, label: string): void {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

function serverFetch(server: ProjectServer) {
    return async (url: string, init?: HttpRequestInit) => await server.handle(new Request(new URL(url, SERVER_ORIGIN), init as RequestInit)) as unknown as HttpResponseLike & StreamingResponse;
}

class BundleWorkers {
    public readonly errors: string[] = [];

    public constructor(private readonly server: ProjectServer) {
    }

    public spawn(url: string): ProjectWorker {
        const id = decodeURIComponent(url.slice(PROJECT_API_PREFIX.length).split("/")[PROJECT_ID_SEGMENT]);
        const bundlePath = this.server.bundlePathOf(id);
        if (bundlePath === undefined) throw new Error(`the project server has no bundle for ${url}`);
        const worker = new Worker(bundlePath, MODULE_WORKER);
        worker.addEventListener("error", event => this.errors.push(event.message));
        return worker as unknown as ProjectWorker;
    }
}

function noCanvas(): OffscreenCanvas {
    throw new Error(`a ${PROJECT_WORLD_BACKEND} project world needs no canvas`);
}

async function appWaitsFor(app: BlueprintViewTestWorld, condition: () => boolean, timeoutMs: number): Promise<boolean> {
    const deadline = performance.now() + timeoutMs;
    while (!condition()) {
        if (performance.now() > deadline) return false;
        await new Promise(done => setTimeout(done, POLL_INTERVAL_MS));
        await app.settle();
    }
    return true;
}

function textsNamed(app: BlueprintViewTestWorld, name: string): readonly string[] {
    const texts: string[] = [];
    new EntityQuery(app.world, [UiText]).stream({read: {text: UiText}}, {includeEntity: true}).forEach(({entity, text}) => {
        if (app.world.entityManager.nameOf(entity) === name) texts.push(text.text);
    });
    return texts;
}

function statusOf(app: BlueprintViewTestWorld): string {
    return app.component(app.entity("blueprintStatus"), UiText).text;
}

function ownerNamed(workspace: EditorWorkspace, name: string): Entity | undefined {
    return workspace.entities.find(summary => summary.name === name)?.entity;
}

function traceOf(app: BlueprintViewTestWorld): EditorBlueprintTraceEvent | undefined {
    return app.project.blueprints.debug.session.traceOf(GRAPH);
}

function ran(trace: EditorBlueprintTraceEvent | undefined, nodeId: string): boolean {
    return (trace?.nodes.find(node => node.id === nodeId)?.runs ?? NO_RUNS) > NO_RUNS;
}

function summed(trace: EditorBlueprintTraceEvent | undefined): unknown {
    return trace?.nodes.find(node => node.id === SUM_NODE)?.values[SUM_PIN];
}

async function clickHeader(app: BlueprintViewTestWorld, nodeId: string): Promise<void> {
    const canvas = app.canvas, box = nodeBoxesOf(canvas.editor.layout!, canvas.view, app.project.blueprints.look.placementStep).get(nodeId)!;
    const placed = app.project.blueprints.placement.box!;
    const at: BlueprintPoint = {x: placed.left + box.left + box.width * HALF, y: placed.top + box.top + box.header * HALF};
    await app.frame({type: "pointerMove", ...at, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Left, ...at, ...NO_MODIFIERS});
    await app.frame({type: "pointerUp", button: PointerButton.Left, ...at, ...NO_MODIFIERS});
}

async function toggleBreakpointOn(app: BlueprintViewTestWorld, nodeId: string): Promise<void> {
    await clickHeader(app, nodeId);
    await app.press(Key.F9);
    await app.project.blueprints.debug.session.settled();
}

async function verifyTraceAndValues(app: BlueprintViewTestWorld, workspace: EditorWorkspace): Promise<void> {
    const project = app.project, moving = ownerNamed(workspace, FIRST_OWNER), idle = ownerNamed(workspace, OTHER_OWNER);
    await project.play.togglePlay();
    const traced = await appWaitsFor(app, () => typeof summed(traceOf(app)) === "number" && textsNamed(app, VALUE_TEXT_NAME).length > 0, PLAY_TIMEOUT_MS);
    const trace = traceOf(app);
    expect(traced && trace?.entity === moving && ran(trace, BREAKPOINT_NODE), `in Play the shown graph is traced on its first owner ${FIRST_OWNER}: ${BREAKPOINT_NODE} runs and ${SUM_NODE}.${SUM_PIN} passes on a number (${JSON.stringify(trace)})`);
    expect(statusOf(app).startsWith(TRACING_PREFIX + FIRST_OWNER), `the status line says which entity is traced (${statusOf(app)})`);
    expect(textsNamed(app, VALUE_TEXT_NAME).length > 0, `the canvas draws the last values next to their output pins (${JSON.stringify(textsNamed(app, VALUE_TEXT_NAME))})`);
    if (idle === undefined) return;
    workspace.select([idle]);
    await project.blueprints.debug.watch.setTarget(GRAPH_PATH, "selected");
    const followed = await appWaitsFor(app, () => traceOf(app)?.entity === idle, PLAY_TIMEOUT_MS);
    expect(followed && !ran(traceOf(app), BREAKPOINT_NODE), `tracing the selected entity follows the Hierarchy to ${OTHER_OWNER}, which does not move (${JSON.stringify(traceOf(app))})`);
    await project.blueprints.debug.watch.setTarget(GRAPH_PATH, "firstOwner");
    const back = await appWaitsFor(app, () => traceOf(app)?.entity === moving, PLAY_TIMEOUT_MS);
    expect(back, `First owner traces ${FIRST_OWNER} again (${JSON.stringify(traceOf(app)?.entity)})`);
}

async function verifyBreakpointAndStep(app: BlueprintViewTestWorld): Promise<void> {
    const project = app.project, debug = project.blueprints.debug;
    await toggleBreakpointOn(app, BREAKPOINT_NODE);
    const paused = await appWaitsFor(app, () => project.play.mode === "paused" && debug.hit?.nodeId === BREAKPOINT_NODE && statusOf(app).startsWith(PAUSED_AT_PREFIX), PLAY_TIMEOUT_MS);
    expect(paused, `F9 on ${BREAKPOINT_NODE} sets a breakpoint the world pauses at, and the status line says so (${project.play.stateText}; ${statusOf(app)})`);
    if (!paused) return;
    const ticks = project.play.gameplayTicks;
    await project.play.step();
    const stepped = await appWaitsFor(app, () => project.play.mode === "paused" && project.play.gameplayTicks === ticks + ONE_TICK && debug.hit?.nodeId === BREAKPOINT_NODE, PLAY_TIMEOUT_MS);
    expect(stepped, `Step runs one more tick and pauses at ${BREAKPOINT_NODE} again (${ticks} -> ${project.play.gameplayTicks}, ${project.play.stateText})`);
    await toggleBreakpointOn(app, BREAKPOINT_NODE);
    await project.play.togglePause();
    const resumed = await appWaitsFor(app, () => project.play.mode === "play" && traceOf(app) !== undefined && traceOf(app)!.tick > ticks + ONE_TICK && debug.hit === undefined, PLAY_TIMEOUT_MS);
    expect(resumed, `with the breakpoint off, Play goes on past ${BREAKPOINT_NODE} (${project.play.stateText})`);
    await project.play.togglePlay();
    const stopped = await appWaitsFor(app, () => project.play.mode === "edit" && textsNamed(app, VALUE_TEXT_NAME).length === 0, PLAY_TIMEOUT_MS);
    expect(stopped, `Stop leaves the graph without traced values (${JSON.stringify(textsNamed(app, VALUE_TEXT_NAME))})`);
}

async function verifyBlueprintDebugging(server: ProjectServer, folder: string): Promise<void> {
    const lines: string[] = [];
    const workers = new BundleWorkers(server);
    const app = new BlueprintViewTestWorld(new MemoryPlatform(), "cells");
    const project = app.project;
    const session = new ProjectWorldSession({
        projectPath: folder,
        backend: PROJECT_WORLD_BACKEND,
        createCanvas: noCanvas,
        fetch: serverFetch(server),
        spawnWorker: url => workers.spawn(url),
        report: (level, text) => lines.push(`${level}: ${text}`),
        onEvent: event => project.receive(event),
        onWorldChanged: (change, remap) => project.worldChanged(change, remap),
    });
    project.session = session;
    try {
        await session.open();
        const loaded = await appWaitsFor(app, () => lines.some(line => LOADED_LINE.test(line)), LOAD_TIMEOUT_MS);
        expect(loaded, `the session builds the blueprint fixture and starts its world (${JSON.stringify(lines)})`);
        const opened = await appWaitsFor(app, () => project.workspace?.scenes.activeTab.scenes.some(entry => entry.path === START_SCENE && entry.loaded) === true && ownerNamed(project.workspace, FIRST_OWNER) !== undefined, LOAD_TIMEOUT_MS);
        const workspace = project.workspace;
        expect(opened && workspace !== undefined, `the app opens ${START_SCENE} in a workspace over the world`);
        if (!loaded || !opened || workspace === undefined) return;
        project.blueprints.open(GRAPH_PATH);
        const reported = await appWaitsFor(app, () => project.blueprints.active?.report !== undefined && project.blueprints.placement.box !== undefined, REPORT_TIMEOUT_MS);
        const watched = await appWaitsFor(app, () => project.blueprints.debug.session.watchedGraphs.includes(GRAPH), REPORT_TIMEOUT_MS);
        expect(reported && watched, `the app shows ${GRAPH_PATH} and watches ${GRAPH} in the world (${JSON.stringify(project.blueprints.active?.report?.problems)})`);
        if (!reported || !watched) return;
        await verifyTraceAndValues(app, workspace);
        await verifyBreakpointAndStep(app);
        const errorLines = lines.filter(line => line.startsWith("error: "));
        const consoleErrors = project.console.log.entries.filter(entry => entry.level === "error").map(entry => entry.text);
        expect(errorLines.length === 0 && consoleErrors.length === 0 && workers.errors.length === 0, `no error lines, console errors or worker errors (${JSON.stringify([...errorLines, ...consoleErrors, ...workers.errors])})`);
    } finally {
        app.dispose();
    }
}

async function main(): Promise<void> {
    if (typeof (globalThis as {Worker?: unknown}).Worker !== "function") {
        log("editor app blueprint debugging check: skipped, this runtime has no Web Worker global");
        return;
    }
    if (process.argv.includes(DIST_FLAG)) {
        log("editor app blueprint debugging check: skipped, a built site holds no project bundles");
        return;
    }
    if (process.versions.bun === undefined) {
        log("editor app blueprint debugging check: skipped, building project workers needs bun");
        return;
    }
    mkdirSync(FIXTURE_PARENT, {recursive: true});
    const folder = mkdtempSync(join(FIXTURE_PARENT, FIXTURE_PREFIX));
    cpSync(SOURCE_PROJECT, folder, {recursive: true, filter: source => !SKIPPED_FOLDERS.has(basename(source))});
    const server = createProjectServer({repoRoot: ROOT, bun: {path: process.execPath}, browse: false});
    try {
        await verifyBlueprintDebugging(server, folder);
    } catch (error) {
        expect(false, `editor app blueprint debugging: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    } finally {
        server.close();
        rmSync(folder, {recursive: true, force: true, maxRetries: FIXTURE_REMOVAL_RETRIES});
    }
    if (failures > 0) {
        console.error(`${failures} editor app blueprint debugging failures`);
        process.exit(1);
    }
    log("editor app blueprint debugging OK");
    process.exit(0);
}

void main();
