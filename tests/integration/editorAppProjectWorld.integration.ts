import {appendFileSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {basename, join, resolve} from "path";
import {createProjectServer} from "../../src/editor/desktop";
import type {ProjectServer} from "../../src/editor/desktop";
import type {HttpRequestInit, HttpResponseLike} from "../../src/editor/project/httpFetch";
import {PROJECT_API_PREFIX} from "../../src/editor/project/projectServerApi";
import type {StreamingResponse} from "../../src/editor/project/serverEvents";
import type {Entity} from "../../src/engine/core";
import {MemoryPlatform} from "../../src/engine/testing";
import {UiVectorFieldState} from "../../src/engine/ui";
import type {EditorEntitySummary, EditorFieldValue} from "../../src/editor/editorProtocol";
import type {EditorAppProject} from "../../src/editor/app/scripts/editorAppProject";
import {InspectorTestWorld} from "../../src/editor/app/scripts/inspectorTestHarness";
import type {EditorWorkspace} from "../../src/editor/model/editorWorkspace";
import type {ProjectPlay} from "../../src/editor/model/projectPlay";
import type {ProjectWorker} from "../../src/editor/model/projectWorker";
import type {ProjectWorldConsole} from "../../src/editor/model/projectWorldConsole";
import {ProjectWorldSession} from "../../src/editor/model/projectWorldSession";

const ROOT = resolve(__dirname, "..", "..");
const DIST_FLAG = "--dist";
const SERVER_ORIGIN = "http://localhost";
const SOURCE_PROJECT = join(ROOT, "demo", "widgets");
const FIXTURE_PARENT = join(ROOT, "dist");
const FIXTURE_PREFIX = "editorAppProjectWorld-";
const FIXTURE_REMOVAL_RETRIES = 5;
const SKIPPED_FOLDERS: ReadonlySet<string> = new Set(["generated", ".jsengine"]);
const TEST_SUFFIX = ".test.ts";
const EDITED_SCRIPT = join("scripts", "galleryConsole.ts");
const LOAD_TIMEOUT_MS = 180_000;
const RELOAD_TIMEOUT_MS = 120_000;
const POLL_INTERVAL_MS = 20;
const LOADED_LINE = /^info: Loaded (.+): (\d+) entities$/;
const RELOADED_LINE = /^info: Reloaded the game code \((\d+) entities carried over\)$/;
const ENTITY_COUNT_GROUP = 2;
const CARRIED_COUNT_GROUP = 1;
const MODULE_WORKER: WorkerOptions = {type: "module"};
const PROJECT_ID_SEGMENT = 0;
const PROJECT_WORLD_BACKEND = "pixels";
const VIEW_WIDTH_PX = 64;
const VIEW_HEIGHT_PX = 48;
const SHOWN_FRAMES = 6;
const FRAME_TIMEOUT_MS = 30_000;
const CONSOLE_TIMEOUT_MS = 30_000;
const START_SCENE = "scenes/gallery.scene.json";
const RENAMED_BY_THE_APP = "renamedByTheApp";
const REPARENT_LABEL = "Reparent";
const EDITED_ROOTS = 2;
const WORKSPACE_TIMEOUT_MS = 60_000;
const INSPECTED_ENTITY = "camera";
const NUMBER_TYPE_NAME = "Camera";
const NUMBER_KEY = "nearPlaneDistance";
const TYPED_NUMBER = "0.5";
const WRITTEN_NUMBER = 0.5;
const VECTOR_TYPE_NAME = "LocalPosition";
const VECTOR_KEY = "xyz";
const VECTOR_AXES = 3;
const TYPED_AXIS = 0;
const TYPED_AXIS_TEXT = "3";
const WRITTEN_AXIS = 3;
const INSPECTOR_UNDO_STEPS = 2;
const PLAY_SCRIPT = join("scripts", "playLog.ts");
const PLAY_LOG_TEXT = "play log: the first gameplay tick ran";
const SPAWNED_IN_PLAY = "spawnedInPlay";
const SPAWNED_IN_PLAY_COUNT = 1;
const PLAY_SCRIPT_SOURCE = `import {commandBufferOf, System} from "@jsengine/engine/core";

export class PlayLogSystem extends System {
    private logged = false;

    onUpdate(): void {
        if (this.logged) return;
        this.logged = true;
        commandBufferOf(this.world).createEntity(${JSON.stringify(SPAWNED_IN_PLAY)});
        console.info(${JSON.stringify(PLAY_LOG_TEXT)});
    }
}
`;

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

const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));

async function waitUntil(condition: () => boolean, timeoutMs: number): Promise<boolean> {
    const deadline = performance.now() + timeoutMs;
    while (!condition()) {
        if (performance.now() > deadline) return false;
        await sleep(POLL_INTERVAL_MS);
    }
    return true;
}

function serverFetch(server: ProjectServer) {
    return async (url: string, init?: HttpRequestInit) => await server.handle(new Request(new URL(url, SERVER_ORIGIN), init as RequestInit)) as unknown as HttpResponseLike & StreamingResponse;
}

function copyProject(folder: string): void {
    cpSync(SOURCE_PROJECT, folder, {
        recursive: true,
        filter: source => !SKIPPED_FOLDERS.has(basename(source)) && !source.endsWith(TEST_SUFFIX),
    });
    writeFileSync(join(folder, PLAY_SCRIPT), PLAY_SCRIPT_SOURCE);
}

class BundleWorkers {
    public readonly spawned: Worker[] = [];
    public readonly errors: string[] = [];

    public constructor(private readonly server: ProjectServer) {
    }

    public spawn(url: string): ProjectWorker {
        const id = decodeURIComponent(url.slice(PROJECT_API_PREFIX.length).split("/")[PROJECT_ID_SEGMENT]);
        const bundlePath = this.server.bundlePathOf(id);
        if (bundlePath === undefined) throw new Error(`the project server has no bundle for ${url}`);
        const worker = new Worker(bundlePath, MODULE_WORKER);
        worker.addEventListener("error", event => this.errors.push(event.message));
        this.spawned.push(worker);
        return worker as unknown as ProjectWorker;
    }
}

function noCanvas(): OffscreenCanvas {
    throw new Error(`a ${PROJECT_WORLD_BACKEND} project world needs no canvas`);
}

function isViewSizedFrame(frame: unknown): boolean {
    const size = frame as {readonly widthPx?: unknown, readonly heightPx?: unknown} | undefined;
    return size?.widthPx === VIEW_WIDTH_PX && size?.heightPx === VIEW_HEIGHT_PX;
}

async function showsFramesOfTheViewSize(session: ProjectWorldSession): Promise<boolean> {
    const frames = session.frames;
    frames.show(VIEW_WIDTH_PX, VIEW_HEIGHT_PX);
    const sized = await waitUntil(() => {
        frames.frameShown();
        return isViewSizedFrame(frames.frame);
    }, FRAME_TIMEOUT_MS);
    if (!sized) return false;
    const firstSized = frames.frameNumber;
    return await waitUntil(() => {
        frames.frameShown();
        return frames.frameNumber >= firstSized + SHOWN_FRAMES;
    }, FRAME_TIMEOUT_MS);
}

function matchOf(lines: readonly string[], pattern: RegExp): RegExpExecArray | undefined {
    for (const line of lines) {
        const match = pattern.exec(line);
        if (match !== null) return match;
    }
    return undefined;
}

async function entityNamesOf(session: ProjectWorldSession): Promise<(string | null)[]> {
    return (await session.request({op: "listEntities"})).entities.map(entity => entity.name);
}

async function listedEntities(session: ProjectWorldSession): Promise<readonly EditorEntitySummary[]> {
    return (await session.request({op: "listEntities"})).entities;
}

function summaryOf(entities: readonly EditorEntitySummary[], entity: EditorEntitySummary["entity"]): EditorEntitySummary | undefined {
    return entities.find(summary => summary.entity === entity);
}

function workspaceIdle(workspace: EditorWorkspace): Promise<void> {
    return new Promise(resolve => workspace.whenIdle(resolve));
}

async function openedWorkspace(project: EditorAppProject): Promise<EditorWorkspace | undefined> {
    const opened = await waitUntil(() => {
        const workspace = project.workspace;
        const start = workspace?.scenes.activeTab.scenes.find(entry => entry.path === START_SCENE && entry.loaded && entry.sceneId !== null);
        return workspace !== undefined && start !== undefined && workspace.entities.length > 0 && workspace.entities.every(summary => summary.sceneId === start.sceneId);
    }, WORKSPACE_TIMEOUT_MS);
    const workspace = project.workspace;
    if (!opened || workspace === undefined) return undefined;
    await workspaceIdle(workspace);
    return workspace;
}

async function verifyWorkspaceEdits(session: ProjectWorldSession, workspace: EditorWorkspace): Promise<EditorEntitySummary | undefined> {
    const roots = (await listedEntities(session)).filter(summary => summary.parent === null && summary.name !== null);
    expect(roots.length >= EDITED_ROOTS, `the gallery has two named roots to edit (${roots.length})`);
    if (roots.length < EDITED_ROOTS) return undefined;
    const [renamed, moved] = roots;
    await workspace.rename(renamed.entity, RENAMED_BY_THE_APP);
    await workspace.reparent([moved.entity], {parent: renamed.entity, before: null});
    const edited = await listedEntities(session);
    const editedApplied = summaryOf(edited, renamed.entity)?.name === RENAMED_BY_THE_APP && summaryOf(edited, moved.entity)?.parent === renamed.entity;
    expect(editedApplied && workspace.undo.undoLabel === REPARENT_LABEL, `the app's workspace renamed ${renamed.name} and reparented ${moved.name} under it in the project's world (undo: ${workspace.undo.undoLabel})`);
    await workspace.undoLast();
    await workspace.undoLast();
    const undone = await listedEntities(session);
    const undoneApplied = summaryOf(undone, renamed.entity)?.name === renamed.name && summaryOf(undone, moved.entity)?.parent === null;
    expect(undoneApplied && !workspace.undo.canUndo, `two undos put ${moved.name} back at the root and the name ${renamed.name} back, as the client lists them`);
    return renamed;
}

async function fieldOf(session: ProjectWorldSession, entity: EditorEntitySummary["entity"], typeName: string, key: string): Promise<EditorFieldValue | undefined> {
    return (await session.request({op: "getEntity", entity})).components.find(component => component.typeName === typeName)?.fields[key];
}

async function inspectedFields(session: ProjectWorldSession, entity: EditorEntitySummary["entity"]): Promise<string> {
    return JSON.stringify([await fieldOf(session, entity, NUMBER_TYPE_NAME, NUMBER_KEY), await fieldOf(session, entity, VECTOR_TYPE_NAME, VECTOR_KEY)]);
}

async function inspectorShows(inspector: InspectorTestWorld, condition: () => boolean): Promise<boolean> {
    const deadline = performance.now() + WORKSPACE_TIMEOUT_MS;
    while (!condition()) {
        if (performance.now() > deadline) return false;
        await sleep(POLL_INTERVAL_MS);
        inspector.world.step();
    }
    return true;
}

function vectorAxisEntities(inspector: InspectorTestWorld): readonly Entity[] {
    const vector = inspector.panel.fields.find(field => field.typeName === VECTOR_TYPE_NAME && field.key === VECTOR_KEY)?.binding.drawer.widgets[0];
    return vector === undefined || !inspector.world.entityManager.exists(vector) ? [] : inspector.component(vector, UiVectorFieldState).values;
}

async function verifyInspectorEdits(session: ProjectWorldSession, inspector: InspectorTestWorld, workspace: EditorWorkspace): Promise<void> {
    const camera = (await listedEntities(session)).find(summary => summary.name === INSPECTED_ENTITY);
    expect(camera !== undefined, `the gallery has a ${INSPECTED_ENTITY} entity to inspect`);
    if (camera === undefined) return;
    const before = await inspectedFields(session, camera.entity);
    workspace.select([camera.entity]);
    const shown = await inspectorShows(inspector, () => vectorAxisEntities(inspector).length === VECTOR_AXES && inspector.world.entityManager.exists(inspector.widget(NUMBER_TYPE_NAME, NUMBER_KEY)));
    expect(shown, `the app inspector shows ${NUMBER_TYPE_NAME}.${NUMBER_KEY} and ${VECTOR_TYPE_NAME}.${VECTOR_KEY} for the selected ${INSPECTED_ENTITY}`);
    if (!shown) return;
    await inspector.typeAndSubmit(inspector.widget(NUMBER_TYPE_NAME, NUMBER_KEY), TYPED_NUMBER);
    await workspaceIdle(workspace);
    await inspector.typeAndSubmit(vectorAxisEntities(inspector)[TYPED_AXIS], TYPED_AXIS_TEXT);
    await workspaceIdle(workspace);
    const number = await fieldOf(session, camera.entity, NUMBER_TYPE_NAME, NUMBER_KEY);
    const vector = await fieldOf(session, camera.entity, VECTOR_TYPE_NAME, VECTOR_KEY);
    const edited = number === WRITTEN_NUMBER && Array.isArray(vector) && vector[TYPED_AXIS] === WRITTEN_AXIS;
    expect(edited && workspace.undo.undoLabel === `Edit ${VECTOR_TYPE_NAME}.${VECTOR_KEY}`, `the app inspector wrote ${NUMBER_TYPE_NAME}.${NUMBER_KEY} = ${JSON.stringify(number)} and ${VECTOR_TYPE_NAME}.${VECTOR_KEY} = ${JSON.stringify(vector)} into the project's world (undo: ${workspace.undo.undoLabel})`);
    for (let step = 0; step < INSPECTOR_UNDO_STEPS; step++) await workspace.undoLast();
    const undone = await inspectedFields(session, camera.entity);
    expect(undone === before, `two undos restore the inspected fields as the client reads them (${undone}, was ${before})`);
}

async function verifyPlayStepStop(session: ProjectWorldSession, play: ProjectPlay, projectConsole: ProjectWorldConsole): Promise<void> {
    const editedNames = await entityNamesOf(session);
    await play.togglePlay();
    expect(play.mode === "play", `Play puts the project's world in play mode (${play.stateText})`);
    await play.step();
    expect(play.mode === "paused" && play.gameplayTicks > 0, `Step pauses it after one more gameplay tick (${play.stateText})`);
    const logged = await waitUntil(() => projectConsole.log.entries.some(entry => entry.level === "info" && entry.text === PLAY_LOG_TEXT), CONSOLE_TIMEOUT_MS);
    expect(logged, `the project's console.info from its first gameplay tick reaches the console log (${JSON.stringify(projectConsole.log.entries.map(entry => entry.text))})`);
    const spawned = (await entityNamesOf(session)).filter(name => name === SPAWNED_IN_PLAY).length;
    expect(spawned === SPAWNED_IN_PLAY_COUNT && !editedNames.includes(SPAWNED_IN_PLAY), `gameplay ran: ${PLAY_SCRIPT} spawned ${SPAWNED_IN_PLAY} (${spawned})`);
    await play.togglePlay();
    const restoredNames = await entityNamesOf(session);
    const restored = restoredNames.length === editedNames.length && !restoredNames.includes(SPAWNED_IN_PLAY);
    expect(play.mode === "edit" && restored, `Stop restores the edit-mode world (${play.stateText}, ${restoredNames.length} of ${editedNames.length} entities)`);
}

async function verifyProjectWorld(server: ProjectServer, folder: string): Promise<void> {
    const lines: string[] = [];
    const workers = new BundleWorkers(server);
    const report = (level: string, text: string): void => {
        lines.push(`${level}: ${text}`);
    };
    const inspector = new InspectorTestWorld(new MemoryPlatform());
    const project: EditorAppProject = inspector.project;
    const session = new ProjectWorldSession({
        projectPath: folder,
        backend: PROJECT_WORLD_BACKEND,
        createCanvas: noCanvas,
        fetch: serverFetch(server),
        spawnWorker: url => workers.spawn(url),
        report,
        onEvent: event => project.receive(event),
        onWorldChanged: (change, remap) => project.worldChanged(change, remap),
    });
    project.session = session;
    try {
        await session.open();
        const loaded = await waitUntil(() => matchOf(lines, LOADED_LINE) !== undefined, LOAD_TIMEOUT_MS);
        const entityCount = Number(matchOf(lines, LOADED_LINE)?.[ENTITY_COUNT_GROUP] ?? 0);
        expect(loaded && entityCount > 0, `the session builds the widgets gallery, starts its editor worker and reports its entities (${entityCount}; ${JSON.stringify(lines)})`);
        expect(workers.spawned.length === 1, `one editor worker runs the project (${workers.spawned.length})`);
        if (!loaded) return;
        const workspace = await openedWorkspace(project);
        expect(workspace !== undefined, `the app hosts one workspace over the world's session and opens the start scene ${START_SCENE} in it`);
        if (workspace === undefined) return;
        const drawing = await showsFramesOfTheViewSize(session);
        expect(drawing, `the world renders frames at the size the view asks for and keeps drawing while they are acknowledged (${session.frames.frameNumber} frames)`);
        await verifyPlayStepStop(session, project.play, project.console);
        const selected = await verifyWorkspaceEdits(session, workspace);
        await verifyInspectorEdits(session, inspector, workspace);
        if (selected !== undefined) workspace.select([selected.entity]);
        const sessionBefore = workspace.session;
        appendFileSync(join(folder, EDITED_SCRIPT), "\n");
        const reloaded = await waitUntil(() => matchOf(lines, RELOADED_LINE) !== undefined, RELOAD_TIMEOUT_MS);
        const carried = Number(matchOf(lines, RELOADED_LINE)?.[CARRIED_COUNT_GROUP] ?? 0);
        expect(reloaded && carried === entityCount, `editing ${EDITED_SCRIPT} rebuilds the project and the session hot-reloads it into a new worker, carrying every entity over (${carried} of ${entityCount}; ${JSON.stringify(lines)})`);
        expect(workers.spawned.length === 2, `the reload started a second editor worker (${workers.spawned.length})`);
        const rebound = await waitUntil(() => workspace.session !== sessionBefore, RELOAD_TIMEOUT_MS);
        const reselected = summaryOf(await listedEntities(session), workspace.selection[0]);
        expect(rebound && project.workspace === workspace && reselected?.name === selected?.name, `the same workspace is rebound to the reloaded world with its selection remapped (${reselected?.name})`);
        const consoleErrors = project.console.log.entries.filter(entry => entry.level === "error").map(entry => entry.text);
        const errorLines = lines.filter(line => line.startsWith("error: "));
        expect(errorLines.length === 0 && consoleErrors.length === 0 && workers.errors.length === 0, `no error lines, console errors or worker errors (${JSON.stringify([...errorLines, ...consoleErrors, ...workers.errors])})`);
    } finally {
        inspector.dispose();
    }
}

async function main(): Promise<void> {
    if (typeof (globalThis as {Worker?: unknown}).Worker !== "function") {
        log("editor app project world check: skipped, this runtime has no Web Worker global");
        return;
    }
    if (process.argv.includes(DIST_FLAG)) {
        log("editor app project world check: skipped, a built site holds no project bundles");
        return;
    }
    if (process.versions.bun === undefined) {
        log("editor app project world check: skipped, building project workers needs bun");
        return;
    }
    mkdirSync(FIXTURE_PARENT, {recursive: true});
    const folder = mkdtempSync(join(FIXTURE_PARENT, FIXTURE_PREFIX));
    copyProject(folder);
    const server = createProjectServer({repoRoot: ROOT, bun: {path: process.execPath}, browse: false});
    try {
        await verifyProjectWorld(server, folder);
    } catch (error) {
        expect(false, `editor app project world: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    } finally {
        server.close();
        rmSync(folder, {recursive: true, force: true, maxRetries: FIXTURE_REMOVAL_RETRIES});
    }
    if (failures > 0) {
        console.error(`${failures} editor app project world failures`);
        process.exit(1);
    }
    log("editor app project world OK");
    process.exit(0);
}

void main();
