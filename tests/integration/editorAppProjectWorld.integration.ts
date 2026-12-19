import {appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "fs";
import {basename, join, resolve} from "path";
import {createProjectServer} from "../../src/editor/desktop";
import type {ProjectServer} from "../../src/editor/desktop";
import type {HttpRequestInit, HttpResponseLike} from "../../src/editor/project/httpFetch";
import {PROJECT_API_PREFIX} from "../../src/editor/project/projectServerApi";
import type {StreamingResponse} from "../../src/editor/project/serverEvents";
import type {Entity} from "../../src/engine/core";
import {Key} from "../../src/engine/input";
import {insertRenderBackendMarker} from "../../src/engine/rendering";
import {SPRITE_PATTERN_FILE_FORMAT, SPRITE_PATTERN_FILE_VERSION} from "../../src/engine/rendering/2d";
import {MemoryPlatform} from "../../src/engine/testing";
import {openUiPicker, UiList, UiPicker, UiVectorFieldState} from "../../src/engine/ui";
import type {EditorEntitySummary, EditorFieldValue} from "../../src/editor/editorProtocol";
import {CommandUiMenuBar} from "../../src/editor/app/scripts/commandMenuBar";
import type {EditorAppProject} from "../../src/editor/app/scripts/editorAppProject";
import type {EditorAppPrompts} from "../../src/editor/app/scripts/editorAppPrompts";
import {InspectorTestWorld} from "../../src/editor/app/scripts/inspectorTestHarness";
import {PROJECT_ITEM_PARTS} from "../../src/editor/app/scripts/projectComponents";
import {ProjectTestWorld} from "../../src/editor/app/scripts/projectTestHarness";
import {SCENE_SCREEN_HEIGHT, SCENE_SCREEN_WIDTH, SceneViewTestWorld} from "../../src/editor/app/scripts/sceneViewTestHarness";
import {DataAssetsPanelWorld} from "../../src/editor/app/scripts/dataAssetsTestHarness";
import {HistoryTestWorld} from "../../src/editor/app/scripts/historyTestHarness";
import type {World} from "../../src/engine/core";
import {editorMenuBar} from "../../src/editor/model/editorMenuBar";
import type {EditorWorkspace} from "../../src/editor/model/editorWorkspace";
import {ROOT_FOLDER_PATH} from "../../src/editor/model/projectFiles";
import {parseSceneDocument} from "../../src/engine/scene";
import {ProjectPanel} from "../../src/editor/model/projectPanel";
import type {ProjectPlay} from "../../src/editor/model/projectPlay";
import type {ProjectWorker} from "../../src/editor/model/projectWorker";
import type {ProjectWorldConsole} from "../../src/editor/model/projectWorldConsole";
import {ProjectWorldSession} from "../../src/editor/model/projectWorldSession";
import type {SceneGizmoHandle} from "../../src/editor/model/sceneGizmos";
import {FIRST_SCENE_VIEW} from "../../src/editor/project/dockPanelIds";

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
const RESIZED_VIEW_WIDTH_PX = 80;
const RESIZED_VIEW_HEIGHT_PX = 40;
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
const PATTERN_PATH = "assets/dot.pattern.json";
const PATTERN_SOURCE = JSON.stringify({format: SPRITE_PATTERN_FILE_FORMAT, version: SPRITE_PATTERN_FILE_VERSION, rows: ["#"], palette: [{char: "#", rgb: "#ffffff"}]});
const REFERENCING_ENTITY = "galleryRows";
const REFERENCE_TYPE_NAME = "GalleryList";
const REFERENCE_KEY = "status";
const IMAGE_ENTITY = "galleryTweensImage";
const IMAGE_TYPE_NAME = "UiImage";
const IMAGE_KEY = "image";
const LIST_ENTITY = "fieldsPicker";
const LIST_TYPE_NAME = "UiPicker";
const LIST_KEY = "items";
const ADDED_TYPE_NAME = "LocalScale";
const FIRST_ITEM = 0;
const LOADED_CHOICES = 2;
const CREATED_FOLDER = "createdByTheApp";
const RENAMED_FOLDER = "renamedByTheApp";
const REBUILDS_ON_CODE_CHANGE = true;
const DELETE_CONFIRMED = true;
const PROMPT_TIMEOUT_MS = 10_000;
const PROJECT_PATH_SEPARATOR = "/";
const SAVED_AS_FOLDER = "scenes";
const SAVED_AS_NAME = "savedByTheApp";
const SAVED_AS_PATH = `${SAVED_AS_FOLDER}${PROJECT_PATH_SEPARATOR}${SAVED_AS_NAME}.scene.json`;
const SAVE_TIMEOUT_MS = 30_000;
const PLAY_SCRIPT = join("scripts", "playLog.ts");
const TUNING_SCRIPT = join("scripts", "galleryTuning.ts");
const TUNING_TYPE_NAME = "GalleryTuning";
const TUNING_KEY = "speed";
const TUNING_ASSET = "assets/tuning.asset.json";
const TUNING_FILE_NAME = "tuning.asset.json";
const TYPED_TUNING = "7";
const SAVED_TUNING = 7;
const TUNING_SCRIPT_SOURCE = `import {Resource} from "@jsengine/engine/core";

export class ${TUNING_TYPE_NAME} extends Resource {
    public ${TUNING_KEY} = 1;
}
`;
const TUNING_ASSET_SOURCE = JSON.stringify({format: "jsengine-asset", version: 1, type: TUNING_TYPE_NAME, fields: {[TUNING_KEY]: 1}});
const HISTORY_FIRST_NAME = "historyFirst";
const HISTORY_SECOND_NAME = "historySecond";
const HISTORY_RENAMES = 2;
const SCENE_PIXELS_PER_UNIT_X = 8;
const SCENE_PIXELS_PER_UNIT_Y = 16;
const ARROW_GRAB_SHARE = 0.7;
const ARROW_DRAG_UNITS = 3;
const X_AXIS = 0;
const MOVE_LABEL = "Move";
const WINDOW_LOOK = "pixels";
const ENTERED_FOLDER = "prefabs";
const PROJECT_ITEMS_NAME = "projectItems";
const ENTITY_MENU = "Entity";
const EDIT_MENU = "Edit";
const MENU_ITEM_ID_SEPARATOR = ":";
const CREATED_BY_MENU = 1;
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
    writeFileSync(join(folder, PATTERN_PATH), PATTERN_SOURCE);
    writeFileSync(join(folder, TUNING_SCRIPT), TUNING_SCRIPT_SOURCE);
    writeFileSync(join(folder, TUNING_ASSET), TUNING_ASSET_SOURCE);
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

function isSizedFrame(frame: unknown, widthPx: number, heightPx: number): boolean {
    const size = frame as {readonly widthPx?: unknown, readonly heightPx?: unknown} | undefined;
    return size?.widthPx === widthPx && size?.heightPx === heightPx;
}

async function showsFrameOfSize(session: ProjectWorldSession, widthPx: number, heightPx: number): Promise<boolean> {
    const frames = session.frames;
    frames.show(widthPx, heightPx);
    return await waitUntil(() => {
        frames.frameShown();
        return isSizedFrame(frames.frame, widthPx, heightPx);
    }, FRAME_TIMEOUT_MS);
}

async function showsFramesOfTheViewSize(session: ProjectWorldSession): Promise<boolean> {
    return await showsFrameOfSize(session, VIEW_WIDTH_PX, VIEW_HEIGHT_PX) && await showsFrameOfSize(session, RESIZED_VIEW_WIDTH_PX, RESIZED_VIEW_HEIGHT_PX);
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

async function selectedForInspector(session: ProjectWorldSession, inspector: InspectorTestWorld, workspace: EditorWorkspace, name: string, typeName: string, key: string): Promise<EditorEntitySummary | undefined> {
    const found = (await listedEntities(session)).find(summary => summary.name === name);
    if (found === undefined) return undefined;
    inspector.panel.closedTypes.clear();
    for (const shownTypeName of workspace.schemas.keys()) {
        if (shownTypeName !== typeName) inspector.panel.closedTypes.add(shownTypeName);
    }
    workspace.select([found.entity]);
    const shown = await inspectorShows(inspector, () => inspector.panel.fields.some(field => field.typeName === typeName && field.key === key && field.binding.drawer.widgets.every(widget => inspector.world.entityManager.exists(widget))));
    return shown ? found : undefined;
}

async function chooseInPicker(inspector: InspectorTestWorld, picker: Entity, query: string): Promise<boolean> {
    openUiPicker(inspector.world, picker);
    const loaded = await inspectorShows(inspector, () => inspector.component(picker, UiPicker).items.length >= LOADED_CHOICES);
    if (!loaded) return false;
    await inspector.settle();
    await inspector.frame({type: "text", text: query});
    await inspector.press(Key.Enter);
    return true;
}

async function verifyEditAndUndo(session: ProjectWorldSession, workspace: EditorWorkspace, entity: Entity, typeName: string, key: string, edit: () => Promise<boolean>, expected: (after: EditorFieldValue | undefined) => boolean, label: string): Promise<void> {
    const before = JSON.stringify(await fieldOf(session, entity, typeName, key));
    const edited = await edit();
    await workspaceIdle(workspace);
    const after = await fieldOf(session, entity, typeName, key);
    expect(edited && expected(after) && workspace.undo.undoLabel === `Edit ${typeName}.${key}`, `the app inspector ${label}: ${typeName}.${key} = ${JSON.stringify(after)} (undo: ${workspace.undo.undoLabel})`);
    await workspace.undoLast();
    const undone = JSON.stringify(await fieldOf(session, entity, typeName, key));
    expect(undone === before, `undo restores ${typeName}.${key} as the client reads it (${undone}, was ${before})`);
}

async function verifyReferenceAndListEdits(session: ProjectWorldSession, inspector: InspectorTestWorld, workspace: EditorWorkspace): Promise<void> {
    const camera = (await listedEntities(session)).find(summary => summary.name === INSPECTED_ENTITY);
    const referencing = await selectedForInspector(session, inspector, workspace, REFERENCING_ENTITY, REFERENCE_TYPE_NAME, REFERENCE_KEY);
    expect(camera !== undefined && referencing !== undefined, `the app inspector shows ${REFERENCE_TYPE_NAME}.${REFERENCE_KEY} of ${REFERENCING_ENTITY}`);
    if (camera !== undefined && referencing !== undefined) {
        await verifyEditAndUndo(session, workspace, referencing.entity, REFERENCE_TYPE_NAME, REFERENCE_KEY, () => chooseInPicker(inspector, inspector.widget(REFERENCE_TYPE_NAME, REFERENCE_KEY), INSPECTED_ENTITY),
            after => after === camera.entity, `set the entity reference to ${INSPECTED_ENTITY} through its picker`);
    }
    const image = await selectedForInspector(session, inspector, workspace, IMAGE_ENTITY, IMAGE_TYPE_NAME, IMAGE_KEY);
    expect(image !== undefined, `the app inspector shows ${IMAGE_TYPE_NAME}.${IMAGE_KEY} of ${IMAGE_ENTITY}`);
    if (image !== undefined) {
        await verifyEditAndUndo(session, workspace, image.entity, IMAGE_TYPE_NAME, IMAGE_KEY, () => chooseInPicker(inspector, inspector.widget(IMAGE_TYPE_NAME, IMAGE_KEY), "dot"),
            after => JSON.stringify(after) === JSON.stringify({path: PATTERN_PATH}), `set the asset reference to ${PATTERN_PATH} through its picker`);
    }
    const list = await selectedForInspector(session, inspector, workspace, LIST_ENTITY, LIST_TYPE_NAME, LIST_KEY);
    expect(list !== undefined, `the app inspector shows ${LIST_TYPE_NAME}.${LIST_KEY} of ${LIST_ENTITY}`);
    if (list === undefined) return;
    const listed = await fieldOf(session, list.entity, LIST_TYPE_NAME, LIST_KEY);
    const length = Array.isArray(listed) ? listed.length : 0;
    const press = (part: string) => async (): Promise<boolean> => {
        const button = inspector.binding(LIST_TYPE_NAME, LIST_KEY).drawer.widgets.find(widget => inspector.world.entityManager.nameOf(widget) === `${LIST_TYPE_NAME}.${LIST_KEY}${part}`);
        if (button !== undefined) await inspector.binding(LIST_TYPE_NAME, LIST_KEY).edited(button, "click");
        return button !== undefined;
    };
    await verifyEditAndUndo(session, workspace, list.entity, LIST_TYPE_NAME, LIST_KEY, press("/add"), after => Array.isArray(after) && after.length === length + 1, "added a list item with +");
    await inspectorShows(inspector, () => {
        const shown = inspector.binding(LIST_TYPE_NAME, LIST_KEY).values[FIRST_ITEM];
        return Array.isArray(shown) && shown.length === length;
    });
    await verifyEditAndUndo(session, workspace, list.entity, LIST_TYPE_NAME, LIST_KEY, press(`[${FIRST_ITEM}]/remove`), after => Array.isArray(after) && after.length === length - 1, "removed the first list item with ×");
    if (camera !== undefined) await verifyAddComponent(session, inspector, workspace, camera.entity);
}

async function hasComponent(session: ProjectWorldSession, entity: Entity, typeName: string): Promise<boolean> {
    return (await session.request({op: "getEntity", entity})).components.some(component => component.typeName === typeName);
}

async function verifyAddComponent(session: ProjectWorldSession, inspector: InspectorTestWorld, workspace: EditorWorkspace, camera: Entity): Promise<void> {
    workspace.select([camera]);
    const button = inspector.entity("inspectorAddComponent");
    const shown = await inspectorShows(inspector, () => inspector.world.entityManager.isEnabled(button) && inspector.panel.entities.includes(camera));
    const chosen = shown && await chooseInPicker(inspector, button, ADDED_TYPE_NAME);
    await workspaceIdle(workspace);
    const added = await hasComponent(session, camera, ADDED_TYPE_NAME);
    expect(chosen && added && workspace.undo.undoLabel === `Add ${ADDED_TYPE_NAME}`, `the app's Add Component picker added ${ADDED_TYPE_NAME} to the ${INSPECTED_ENTITY} (undo: ${workspace.undo.undoLabel})`);
    await workspace.undoLast();
    expect(!await hasComponent(session, camera, ADDED_TYPE_NAME), `undo removes the added ${ADDED_TYPE_NAME} as the client reads it`);
}

async function answerText(prompts: EditorAppPrompts, value: string): Promise<boolean> {
    const asked = await waitUntil(() => prompts.pending.length > 0, PROMPT_TIMEOUT_MS);
    prompts.pending.shift()?.answer(value);
    return asked;
}

async function answerChoice(prompts: EditorAppPrompts, value: unknown): Promise<boolean> {
    const asked = await waitUntil(() => prompts.pendingChoices.length > 0, PROMPT_TIMEOUT_MS);
    prompts.pendingChoices.shift()?.answer(value);
    return asked;
}

async function verifyProjectFileOperations(project: EditorAppProject, workspace: EditorWorkspace, folder: string): Promise<void> {
    const panel = new ProjectPanel(workspace, {prompts: project.prompts, rebuildsOnCodeChange: REBUILDS_ON_CODE_CHANGE});
    const created = join(folder, CREATED_FOLDER), renamed = join(folder, RENAMED_FOLDER);
    try {
        panel.bind();
        await panel.reload();
        const creating = panel.createFolder(ROOT_FOLDER_PATH);
        const createAsked = await answerText(project.prompts, CREATED_FOLDER);
        await creating;
        expect(createAsked && existsSync(created) && workspace.undo.undoLabel === "Create Folder", `the app's Project panel created ${CREATED_FOLDER} on disk (undo: ${workspace.undo.undoLabel})`);
        await workspace.undoLast();
        expect(!existsSync(created), `undo removed ${CREATED_FOLDER} from disk`);
        await workspace.redoLast();
        await panel.reload();
        const renaming = panel.rename(CREATED_FOLDER);
        const renameAsked = await answerText(project.prompts, RENAMED_FOLDER);
        await renaming;
        expect(renameAsked && existsSync(renamed) && !existsSync(created) && workspace.undo.undoLabel === "Rename", `redo brought ${CREATED_FOLDER} back and Rename moved it to ${RENAMED_FOLDER} on disk (undo: ${workspace.undo.undoLabel})`);
        await workspace.undoLast();
        expect(existsSync(created) && !existsSync(renamed), `undo renamed it back to ${CREATED_FOLDER} on disk`);
        await panel.reload();
        const removing = panel.remove([CREATED_FOLDER]);
        const removeAsked = await answerChoice(project.prompts, DELETE_CONFIRMED);
        await removing;
        expect(removeAsked && !existsSync(created) && workspace.undo.undoLabel === `Delete ${CREATED_FOLDER}`, `Delete asked first and removed ${CREATED_FOLDER} from disk (undo: ${workspace.undo.undoLabel})`);
        await workspace.undoLast();
        expect(existsSync(created), `undo restored ${CREATED_FOLDER} on disk`);
    } finally {
        await panel.reload();
        panel.dispose();
    }
}

async function verifySaveSceneAs(project: EditorAppProject, workspace: EditorWorkspace, folder: string): Promise<void> {
    const ran = project.commands.file.saveAs.runAlone();
    const asked = await waitUntil(() => project.prompts.pendingSavePaths.length > 0, PROMPT_TIMEOUT_MS);
    const prompt = project.prompts.pendingSavePaths.shift();
    const offered = prompt?.options.folders.includes(SAVED_AS_FOLDER) === true && prompt.options.validate?.(SAVED_AS_FOLDER, SAVED_AS_NAME) === undefined;
    prompt?.answer({folder: SAVED_AS_FOLDER, name: SAVED_AS_NAME});
    const saved = join(folder, ...SAVED_AS_PATH.split(PROJECT_PATH_SEPARATOR));
    const written = await waitUntil(() => existsSync(saved) && workspace.scenes.activeTab.scenes.some(entry => entry.path === SAVED_AS_PATH && !entry.dirty), SAVE_TIMEOUT_MS);
    await workspaceIdle(workspace);
    const entities = written ? parseSceneDocument(JSON.parse(readFileSync(saved, "utf8"))).entities.length : 0;
    expect(ran && asked && offered && written && entities > 0, `File > Save As… asked the app's save-path prompt (folders offered: ${JSON.stringify(prompt?.options.folders)}) and wrote the scene to ${SAVED_AS_PATH} on disk (${entities} entities), now the tab's path`);
}

function menuItemOf(project: EditorAppProject, menuLabel: string, commandId: string): {readonly bar: CommandUiMenuBar, readonly id: string | undefined, readonly disabled: boolean} {
    const bar = new CommandUiMenuBar(editorMenuBar(project.commands));
    const item = bar.menus.find(menu => menu.label === menuLabel)?.items.find(candidate => candidate.id.endsWith(`${MENU_ITEM_ID_SEPARATOR}${commandId}`));
    return {bar, id: item?.id, disabled: item?.disabled === true};
}

async function chooseMenuItem(project: EditorAppProject, workspace: EditorWorkspace, menuLabel: string, commandId: string): Promise<boolean> {
    const {bar, id, disabled} = menuItemOf(project, menuLabel, commandId);
    const ran = id !== undefined && !disabled && bar.run(id);
    await workspaceIdle(workspace);
    return ran;
}

async function verifyMenuCreateAndUndo(session: ProjectWorldSession, project: EditorAppProject, workspace: EditorWorkspace): Promise<void> {
    const before = await listedEntities(session);
    const created = await chooseMenuItem(project, workspace, ENTITY_MENU, project.commands.entity.createEmpty.id);
    const after = await listedEntities(session);
    const added = after.filter(summary => !before.some(existing => existing.entity === summary.entity));
    expect(created && added.length === CREATED_BY_MENU && workspace.undo.canUndo, `Entity > Create Empty from the app's menu bar created ${added.map(summary => summary.name).join(", ")} in the project's world (undo: ${workspace.undo.undoLabel})`);
    const undone = await chooseMenuItem(project, workspace, EDIT_MENU, project.commands.edit.undo.id);
    const restored = await listedEntities(session);
    expect(undone && restored.length === before.length && !restored.some(summary => added.some(created => created.entity === summary.entity)), `Edit > Undo from the app's menu bar removed it again, as the client lists the entities (${restored.length} of ${before.length})`);
}

type MoveArrow = Extract<SceneGizmoHandle, {readonly kind: "moveAxis"}>;

async function sceneMoveArrow(scene: SceneViewTestWorld): Promise<MoveArrow | undefined> {
    let arrow: MoveArrow | undefined;
    await waitUntil(() => {
        scene.world.step();
        const handles = scene.bound?.controller.overlay()?.handles ?? [];
        arrow = handles.find((handle): handle is MoveArrow => handle.kind === "moveAxis" && handle.axisIndex === X_AXIS);
        return arrow !== undefined;
    }, FRAME_TIMEOUT_MS);
    return arrow;
}

async function verifySceneViewGizmoDrag(session: ProjectWorldSession, project: EditorAppProject, workspace: EditorWorkspace): Promise<void> {
    const moved = (await listedEntities(session)).find(summary => summary.name === INSPECTED_ENTITY);
    const scene = new SceneViewTestWorld(new MemoryPlatform(), project);
    await scene.settle();
    const frames = session.sceneViews.framesOf(FIRST_SCENE_VIEW);
    expect(frames !== undefined && moved !== undefined, `the app's Scene view opens the project's scene view and the gallery has a ${INSPECTED_ENTITY} to move`);
    if (frames === undefined || moved === undefined) return;
    frames.show(SCENE_SCREEN_WIDTH * SCENE_PIXELS_PER_UNIT_X, SCENE_SCREEN_HEIGHT * SCENE_PIXELS_PER_UNIT_Y);
    workspace.select([moved.entity]);
    const arrow = await sceneMoveArrow(scene);
    expect(arrow !== undefined, `the Scene view shows frames (${frames.frameNumber}) and a move arrow for the selected ${INSPECTED_ENTITY}`);
    if (arrow === undefined) return;
    const before = await fieldOf(session, moved.entity, VECTOR_TYPE_NAME, VECTOR_KEY);
    const {from, to} = arrow.segment;
    const grab = {x: from.x + (to.x - from.x) * ARROW_GRAB_SHARE, y: from.y + (to.y - from.y) * ARROW_GRAB_SHARE};
    const direction = {x: (to.x - from.x) / Math.hypot(to.x - from.x, to.y - from.y), y: (to.y - from.y) / Math.hypot(to.x - from.x, to.y - from.y)};
    await scene.drag(grab, {x: grab.x + direction.x * ARROW_DRAG_UNITS, y: grab.y + direction.y * ARROW_DRAG_UNITS});
    await workspaceIdle(workspace);
    const after = await fieldOf(session, moved.entity, VECTOR_TYPE_NAME, VECTOR_KEY);
    const movedAlongX = Array.isArray(before) && Array.isArray(after) && (after[X_AXIS] as number) > (before[X_AXIS] as number) && after[1] === before[1] && after[2] === before[2];
    expect(movedAlongX && workspace.undo.undoLabel === MOVE_LABEL, `dragging the Scene view's X arrow through the panel's input moved ${INSPECTED_ENTITY} along X in the project's world (${JSON.stringify(before)} -> ${JSON.stringify(after)}, undo: ${workspace.undo.undoLabel})`);
    await workspace.undoLast();
    const undone = await fieldOf(session, moved.entity, VECTOR_TYPE_NAME, VECTOR_KEY);
    expect(JSON.stringify(undone) === JSON.stringify(before), `one undo puts ${INSPECTED_ENTITY} back as the client reads it (${JSON.stringify(undone)})`);
    workspace.select([]);
}

async function appShows(world: World, condition: () => boolean): Promise<boolean> {
    const deadline = performance.now() + WORKSPACE_TIMEOUT_MS;
    while (!condition()) {
        if (performance.now() > deadline) return false;
        await sleep(POLL_INTERVAL_MS);
        world.step();
    }
    return true;
}

async function nameOf(session: ProjectWorldSession, entity: Entity): Promise<string | null | undefined> {
    return summaryOf(await listedEntities(session), entity)?.name;
}

async function verifyHistoryJump(session: ProjectWorldSession, project: EditorAppProject, workspace: EditorWorkspace): Promise<void> {
    const renamed = (await listedEntities(session)).find(summary => summary.name === INSPECTED_ENTITY);
    expect(renamed !== undefined, `the gallery has a ${INSPECTED_ENTITY} to rename for the History panel`);
    if (renamed === undefined) return;
    await workspace.rename(renamed.entity, HISTORY_FIRST_NAME);
    await workspace.rename(renamed.entity, HISTORY_SECOND_NAME);
    const history = new HistoryTestWorld(new MemoryPlatform(), project);
    const depth = workspace.undo.depth;
    const shown = await appShows(history.world, () => history.shownRows().some(row => row.index === depth - 1));
    expect(shown, `the app's History panel shows the step before the current one (${depth} steps)`);
    if (!shown) return;
    await history.settle();
    await history.clickRow(depth - 1);
    await workspaceIdle(workspace);
    await history.settle();
    const back = await nameOf(session, renamed.entity);
    await history.clickRow(depth);
    await workspaceIdle(workspace);
    const forward = await nameOf(session, renamed.entity);
    expect(back === HISTORY_FIRST_NAME && forward === HISTORY_SECOND_NAME && workspace.undo.depth === depth, `clicking History rows jumped back to ${back} and forward to ${forward} in the project's world`);
    for (let step = 0; step < HISTORY_RENAMES; step++) await workspace.undoLast();
    expect(await nameOf(session, renamed.entity) === INSPECTED_ENTITY, `undo puts the name ${INSPECTED_ENTITY} back`);
}

async function verifyDataAssetEditAndSave(project: EditorAppProject, folder: string): Promise<void> {
    const assets = new DataAssetsPanelWorld(new MemoryPlatform(), project);
    const listed = await appShows(assets.world, () => assets.rowOf(TUNING_FILE_NAME) !== undefined);
    expect(listed, `the app's Data Assets panel lists ${TUNING_ASSET} (${JSON.stringify(assets.rowNames())})`);
    if (!listed) return;
    await assets.settle();
    await assets.click(assets.rowOf(TUNING_FILE_NAME)!);
    const field = (): Entity | undefined => assets.state.form.bindingOf(TUNING_TYPE_NAME, TUNING_KEY)?.drawer.widgets[0];
    const opened = await appShows(assets.world, () => field() !== undefined && assets.world.entityManager.exists(field()!));
    expect(opened, `the Data Assets panel opens ${TUNING_ASSET} with a ${TUNING_TYPE_NAME}.${TUNING_KEY} drawer`);
    if (!opened) return;
    await assets.typeAndSubmit(field()!, TYPED_TUNING);
    const dirty = project.dataAssets?.dirty === true;
    await assets.click(assets.entity("assetsSave"));
    const savedText = (): unknown => JSON.parse(readFileSync(join(folder, ...TUNING_ASSET.split(PROJECT_PATH_SEPARATOR)), "utf8")).fields?.[TUNING_KEY];
    const saved = await waitUntil(() => savedText() === SAVED_TUNING, SAVE_TIMEOUT_MS);
    expect(dirty && saved && project.dataAssets?.dirty === false, `editing ${TUNING_TYPE_NAME}.${TUNING_KEY} marked the draft dirty and Save wrote ${JSON.stringify(savedText())} to ${TUNING_ASSET} on disk`);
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

async function verifyGridFolderDoubleClick(project: EditorAppProject): Promise<void> {
    const grid = new ProjectTestWorld(new MemoryPlatform(), project);
    insertRenderBackendMarker(grid.world, WINDOW_LOOK);
    const listed = await waitUntil(() => {
        grid.world.step();
        return project.projectPanel?.shownItems().some(item => item.path === ENTERED_FOLDER) === true;
    }, WORKSPACE_TIMEOUT_MS);
    expect(listed, `the app's Project grid lists the project's ${ENTERED_FOLDER} folder`);
    if (!listed) return;
    await grid.settle();
    await grid.doubleClick(grid.cellOf(ENTERED_FOLDER));
    const entered = await waitUntil(() => {
        grid.world.step();
        return grid.panel.currentFolder === ENTERED_FOLDER && grid.panel.shownItems().length > 0;
    }, WORKSPACE_TIMEOUT_MS);
    await grid.settle();
    const items = grid.panel.shownItems();
    const rows = grid.component(grid.entity(PROJECT_ITEMS_NAME), UiList).rowCount;
    const names = grid.partTexts(PROJECT_ITEM_PARTS.name);
    expect(entered && rows === items.length && names.length === items.length,
        `double-clicking the ${ENTERED_FOLDER} cell in the Project grid shows only its ${items.length} items (${rows} cells, named ${JSON.stringify(names)})`);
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
        expect(drawing, `the world renders a frame at the size the view asks for, and another after the view is resized (${session.frames.frameNumber} frames)`);
        await verifyPlayStepStop(session, project.play, project.console);
        await verifyMenuCreateAndUndo(session, project, workspace);
        const selected = await verifyWorkspaceEdits(session, workspace);
        await verifyInspectorEdits(session, inspector, workspace);
        await verifyReferenceAndListEdits(session, inspector, workspace);
        await verifySceneViewGizmoDrag(session, project, workspace);
        await verifyProjectFileOperations(project, workspace, folder);
        await verifySaveSceneAs(project, workspace, folder);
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
        await verifyHistoryJump(session, project, workspace);
        await verifyDataAssetEditAndSave(project, folder);
        await verifyGridFolderDoubleClick(project);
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
