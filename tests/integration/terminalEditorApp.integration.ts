import {join, resolve} from "path";
import type {ProjectServer} from "../../src/editor/desktop";
import type {EditorEntitySummary, EditorFieldValue} from "../../src/editor/editorProtocol";
import type {EditorAppProject, EditorAppProjectSession} from "../../src/editor/app/scripts/editorAppProject";
import {InspectorTestWorld} from "../../src/editor/app/scripts/inspectorTestHarness";
import {editedProjectPathOf} from "../../src/editor/app/scripts/projectWorld";
import {projectOpenerOf} from "../../src/editor/app/scripts/projectSessionOpening";
import {SCENE_SCREEN_HEIGHT, SCENE_SCREEN_WIDTH, SceneViewTestWorld} from "../../src/editor/app/scripts/sceneViewTestHarness";
import type {EditorWorkspace} from "../../src/editor/model/editorWorkspace";
import {provideProjectWorldHost} from "../../src/editor/model/providedProjectWorldHost";
import type {SceneGizmoHandle} from "../../src/editor/model/sceneGizmos";
import {FIRST_SCENE_VIEW} from "../../src/editor/project/dockPanelIds";
import type {CellFrame} from "../../src/backends/cells";
import type {Entity} from "../../src/engine/core";
import {insertRenderBackendMarker} from "../../src/engine/rendering";
import {MemoryPlatform} from "../../src/engine/testing";
import {launchParametersFromArguments} from "../../src/hosts/terminal/launchParameters";
import {createTerminalProjectServer, terminalProjectWorldHost} from "../../src/toolchain/launch/terminalEditorHost";
import {TERMINAL_EDITOR_MAIN} from "../../src/toolchain/launch/terminalEditorLaunch";
import {copyProjectSources, withServedProject} from "../support/editorProjectServer";
import {waitUntil} from "../support/waiting";
import {expect, finishTest, skipFile} from "../support/integrationReport";

const ROOT = resolve(__dirname, "..", "..");
const DIST_FLAG = "--dist";
const SOURCE_PROJECT = join(ROOT, "demo", "2d");
const FIXTURE_PREFIX = "terminalEditorApp-";
const PROJECT_NAME = "JsEngine 2D demo";
const START_SCENE = "scenes/main.scene.json";
const LOADED_LINE = /^Loaded (.+): (\d+) entities$/;
const ENTITY_COUNT_GROUP = 2;
const WORKSPACE_TIMEOUT_MS = 60_000;
const FRAME_TIMEOUT_MS = 30_000;
const GAME_VIEW_COLUMNS = 48;
const GAME_VIEW_ROWS = 20;
const EDITED_ENTITY = "cross1";
const VECTOR_TYPE_NAME = "LocalPosition";
const VECTOR_KEY = "xyz";
const X_AXIS = 0;
const ARROW_GRAB_SHARE = 0.7;
const ARROW_DRAG_UNITS = 3;
const MOVE_LABEL = "Move";
const CELLS_LOOK = "cells";

function noticeTexts(project: EditorAppProject): string[] {
    return project.console.log.entries.map(entry => entry.text);
}

function workspaceIdle(workspace: EditorWorkspace): Promise<void> {
    return new Promise(done => workspace.whenIdle(done));
}

async function openedWorkspace(project: EditorAppProject): Promise<EditorWorkspace | undefined> {
    const opened = await waitUntil(() => {
        const start = project.workspace?.scenes.activeTab.scenes.find(entry => entry.path === START_SCENE && entry.loaded && entry.sceneId !== null);
        return start !== undefined && (project.workspace?.entities.length ?? 0) > 0;
    }, WORKSPACE_TIMEOUT_MS);
    const workspace = project.workspace;
    if (!opened || workspace === undefined) return undefined;
    await workspaceIdle(workspace);
    return workspace;
}

async function fieldOf(session: EditorAppProjectSession, entity: Entity, typeName: string, key: string): Promise<EditorFieldValue | undefined> {
    return (await session.request({op: "getEntity", entity})).components.find(component => component.typeName === typeName)?.fields[key];
}

function isCellFrameOf(frame: unknown, columns: number, rows: number): boolean {
    const cells = frame as Partial<CellFrame> | undefined;
    return cells?.width === columns && cells?.height === rows && cells.glyph instanceof Uint32Array;
}

async function showsCellFrames(session: EditorAppProjectSession): Promise<boolean> {
    const frames = session.frames;
    frames.show(GAME_VIEW_COLUMNS, GAME_VIEW_ROWS);
    return await waitUntil(() => {
        frames.frameShown();
        return isCellFrameOf(frames.frame, GAME_VIEW_COLUMNS, GAME_VIEW_ROWS);
    }, FRAME_TIMEOUT_MS);
}

type MoveArrow = Extract<SceneGizmoHandle, {readonly kind: "moveAxis"}>;

async function sceneMoveArrow(scene: SceneViewTestWorld): Promise<MoveArrow | undefined> {
    let arrow: MoveArrow | undefined;
    await waitUntil(() => {
        const handles = scene.bound?.controller.overlay()?.handles ?? [];
        arrow = handles.find((handle): handle is MoveArrow => handle.kind === "moveAxis" && handle.axisIndex === X_AXIS);
        return arrow !== undefined;
    }, FRAME_TIMEOUT_MS, {step: () => scene.world.step()});
    return arrow;
}

async function verifyGizmoDragAndUndo(session: EditorAppProjectSession, project: EditorAppProject, workspace: EditorWorkspace, edited: EditorEntitySummary): Promise<void> {
    const scene = new SceneViewTestWorld(new MemoryPlatform(), project);
    await scene.settle();
    const frames = session.sceneViews.framesOf(FIRST_SCENE_VIEW);
    expect(frames?.backend === "cells", `the app's Scene view opens a cells scene view of the project (${frames?.backend})`);
    if (frames === undefined) return;
    frames.show(SCENE_SCREEN_WIDTH, SCENE_SCREEN_HEIGHT);
    workspace.select([edited.entity]);
    const arrow = await sceneMoveArrow(scene);
    expect(arrow !== undefined, `the cells Scene view shows frames (${frames.frameNumber}) and a move arrow for the selected ${EDITED_ENTITY}`);
    if (arrow === undefined) return;
    const before = await fieldOf(session, edited.entity, VECTOR_TYPE_NAME, VECTOR_KEY);
    const {from, to} = arrow.segment;
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const grab = {x: from.x + (to.x - from.x) * ARROW_GRAB_SHARE, y: from.y + (to.y - from.y) * ARROW_GRAB_SHARE};
    await scene.drag(grab, {x: grab.x + (to.x - from.x) / length * ARROW_DRAG_UNITS, y: grab.y + (to.y - from.y) / length * ARROW_DRAG_UNITS});
    await workspaceIdle(workspace);
    const after = await fieldOf(session, edited.entity, VECTOR_TYPE_NAME, VECTOR_KEY);
    const movedAlongX = Array.isArray(before) && Array.isArray(after) && (after[X_AXIS] as number) > (before[X_AXIS] as number) && after[1] === before[1] && after[2] === before[2];
    expect(movedAlongX && workspace.undo.undoLabel === MOVE_LABEL, `dragging the X arrow moved ${EDITED_ENTITY} along X in the project's world (${JSON.stringify(before)} -> ${JSON.stringify(after)})`);
    await workspace.undoLast();
    const undone = await fieldOf(session, edited.entity, VECTOR_TYPE_NAME, VECTOR_KEY);
    expect(JSON.stringify(undone) === JSON.stringify(before), `one undo puts ${EDITED_ENTITY} back as the client reads it (${JSON.stringify(undone)})`);
}

async function verifyTerminalEditor(server: ProjectServer, folder: string): Promise<void> {
    const withdrawHost = provideProjectWorldHost(terminalProjectWorldHost(server));
    const inspector = new InspectorTestWorld(new MemoryPlatform());
    insertRenderBackendMarker(inspector.world, CELLS_LOOK);
    const project = inspector.project;
    try {
        const projectPath = editedProjectPathOf(launchParametersFromArguments([process.execPath, TERMINAL_EDITOR_MAIN, "--project", folder]));
        expect(projectPath === folder, `the terminal editor's command line names the edited project (${projectPath})`);
        const opening = await projectOpenerOf(inspector.world, project).open(projectPath);
        const loaded = noticeTexts(project).map(text => LOADED_LINE.exec(text)).find(match => match !== null);
        const entityCount = Number(loaded?.[ENTITY_COUNT_GROUP] ?? 0);
        const session = project.session;
        expect(opening.kind === "opened" && opening.name === PROJECT_NAME && entityCount > 0 && session !== undefined,
            `the app opens ${PROJECT_NAME} through the in-process project server and a bun worker and reports its entities (${entityCount}; ${JSON.stringify(noticeTexts(project))})`);
        if (session === undefined) return;
        const listed = (await session.request({op: "listEntities"})).entities;
        expect(listed.length === entityCount, `the client lists the ${entityCount} reported entities (${listed.length})`);
        expect(await showsCellFrames(session), `the project's world draws ${GAME_VIEW_COLUMNS}x${GAME_VIEW_ROWS} cell frames for the Game view`);
        const workspace = await openedWorkspace(project);
        const edited = (await session.request({op: "listEntities"})).entities.find(summary => summary.name === EDITED_ENTITY);
        expect(workspace !== undefined && edited !== undefined, `the app opens ${START_SCENE} in a workspace and it holds ${EDITED_ENTITY}`);
        if (workspace === undefined || edited === undefined) return;
        await verifyGizmoDragAndUndo(session, project, workspace, edited);
        const errors = project.console.log.entries.filter(entry => entry.level === "error").map(entry => entry.text);
        expect(errors.length === 0, `no errors in the app's console (${JSON.stringify(errors)})`);
    } finally {
        inspector.dispose();
        withdrawHost();
    }
}

async function main(): Promise<void> {
    if (typeof (globalThis as {Worker?: unknown}).Worker !== "function" || process.versions.bun === undefined) {
        skipFile("the terminal editor runs its project worker under bun only");
        return;
    }
    if (process.argv.includes(DIST_FLAG)) {
        skipFile("a built site holds no project bundles");
        return;
    }
    await withServedProject({prefix: FIXTURE_PREFIX, label: "terminal editor app", fill: folder => copyProjectSources(SOURCE_PROJECT, folder)}, createTerminalProjectServer(), verifyTerminalEditor);
    finishTest("terminal editor app");
}

void main();
