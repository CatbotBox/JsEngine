import {appendFileSync, utimesSync} from "fs";
import {join, resolve} from "path";
import type {ProjectServer, ToolchainServerStarter} from "../../src/editor/desktop";
import {spawnToolchainServer} from "../../src/editor/desktop/toolchainServerProcess";
import type {EditorAppProject} from "../../src/editor/app/scripts/editorAppProject";
import {InspectorTestWorld} from "../../src/editor/app/scripts/inspectorTestHarness";
import {projectOpenerOf} from "../../src/editor/app/scripts/projectSessionOpening";
import {NESTED_PROJECT_PARAMETER} from "../../src/editor/project/projectServerApi";
import type {EditorWorkspace} from "../../src/editor/model/editorWorkspace";
import {provideProjectWorldHost} from "../../src/editor/model/providedProjectWorldHost";
import type {ProjectWorldHost} from "../../src/editor/model/projectWorldSession";
import {HOLDS_NO_ENTITIES} from "../../src/editor/model/undoStack";
import type {OpenProjectResult} from "../../src/editor/project/projectServerApi";
import type {Entity} from "../../src/engine/core";
import {LaunchParameters} from "../../src/engine/project";
import {insertRenderBackendMarker} from "../../src/engine/rendering";
import type {RenderBackendKind} from "../../src/engine/rendering";
import {MemoryPlatform} from "../../src/engine/testing";
import {terminalProjectWorldHost} from "../../src/toolchain/launch/terminalEditorHost";
import {createBuildingProjectServer, postJson, stackOf} from "../support/editorProjectServer";
import {sleep, waiterWithin} from "../support/waiting";
import {expect, finishTest, skippedWithoutProjectBuilds} from "../support/integrationReport";

const ROOT = resolve(__dirname, "..", "..");
const EDITOR_APP = join(ROOT, "src", "editor", "app");
const SELF_HOSTING_BACKEND: RenderBackendKind = "pixels";
const TERMINAL_BACKEND: RenderBackendKind = "cells";
const NESTED_PROJECT = "demo/2d";
const NESTED_LAUNCH_QUERY = `nesting-depth=1&project=${encodeURIComponent(NESTED_PROJECT)}`;
const HIERARCHY_COUNT_ENTITY = "hierarchyCount";
const COUNT_TEXT_TYPE = "UiText";
const COUNT_TEXT_KEY = "text";
const HIERARCHY_COUNT = /\d+/;
const TOUCHED_SCRIPT = join(EDITOR_APP, "scripts", "historyPanel.ts");
const START_SCENE = "scenes/editor.scene.json";
const EDITED_ENTITY = "toolHand";
const EDITED_TYPE = "UiText";
const EDITED_KEY = "text";
const EDITED_TEXT = "Hand (edited by the outer app)";
const EDIT_LABEL = `Edit ${EDITED_TYPE}.${EDITED_KEY}`;
const START_SCREEN_ENTITY = "startScreen";
const INNER_LAUNCH_QUERY = "nesting-depth=1";
const LOADED_LINE = /^Loaded Editor: (\d+) entities$/;
const RELOADED_LINE = /^Reloaded the game code \((\d+) entities carried over\)$/;
const COUNT_GROUP = 1;
const TIMEOUT_MS = 180_000;
const REQUEST_POLL_INTERVAL_MS = 250;

const BUNDLE_CHANGE = "\n// changed\n";
const OPEN_ROUTE = "open";

const waitUntil = waiterWithin(TIMEOUT_MS);

class ChangedBuilds {
    private bundlePathOrNone: string | undefined;

    public readonly startToolchainServer: ToolchainServerStarter = (repoRoot, bunPath, events) => spawnToolchainServer(repoRoot, bunPath, {
        ...events,
        stdout: text => {
            if (this.bundlePathOrNone !== undefined) appendFileSync(this.bundlePathOrNone, BUNDLE_CHANGE);
            events.stdout(text);
        },
    });

    public async changeNext(server: ProjectServer, projectPath: string): Promise<void> {
        this.bundlePathOrNone = server.bundlePathOf((await postJson<OpenProjectResult>(server, OPEN_ROUTE, {path: projectPath})).id);
    }
}

function recordingLaunchQueries(host: ProjectWorldHost, queries: unknown[]): ProjectWorldHost {
    return {...host, spawnWorker: url => {
        const worker = host.spawnWorker(url);
        const post = worker.postMessage.bind(worker);
        return Object.assign(worker, {postMessage: (message: unknown, transfer: Transferable[] = []) => {
            queries.push((message as {readonly query?: unknown}).query);
            post(message, transfer);
        }});
    }};
}

function lineCount(project: EditorAppProject, pattern: RegExp): number | undefined {
    const match = project.console.log.entries.map(entry => pattern.exec(entry.text)).find(found => found !== null);
    return match === undefined || match === null ? undefined : Number(match[COUNT_GROUP]);
}

function workspaceIdle(workspace: EditorWorkspace): Promise<void> {
    return new Promise(done => workspace.whenIdle(done));
}

async function editedText(project: EditorAppProject, entity: Entity): Promise<unknown> {
    return (await project.request({op: "getEntity", entity})).components.find(component => component.typeName === EDITED_TYPE)?.fields[EDITED_KEY];
}

async function namesOf(project: EditorAppProject): Promise<(string | null)[]> {
    return (await project.request({op: "listEntities"})).entities.map(entity => entity.name);
}

async function eventuallyHasEntityNamed(project: EditorAppProject, name: string): Promise<boolean> {
    const deadline = performance.now() + TIMEOUT_MS;
    while (!(await namesOf(project)).includes(name)) {
        if (performance.now() > deadline) return false;
        await sleep(REQUEST_POLL_INTERVAL_MS);
    }
    return true;
}

async function verifySelfHosting(server: ProjectServer, builds: ChangedBuilds, project: EditorAppProject, inspector: InspectorTestWorld): Promise<void> {
    const launchQueries: unknown[] = [];
    const withdrawHost = provideProjectWorldHost(recordingLaunchQueries(terminalProjectWorldHost(server), launchQueries));
    try {
        const opening = await projectOpenerOf(inspector.world, project).open(EDITOR_APP);
        const loaded = lineCount(project, LOADED_LINE) ?? 0;
        expect(opening.kind === "opened" && loaded > 0, `the app opens src/editor/app as its project and its editor worker loads the app's scene (${loaded} entities; ${JSON.stringify(opening)})`);
        expect(launchQueries[0] === INNER_LAUNCH_QUERY, `the inner app is launched one level deep with no project of its own (${JSON.stringify(launchQueries[0])})`);
        const workspace = project.workspace;
        const opened = await waitUntil(() => workspace?.scenes.activeTab.scenes.some(entry => entry.path === START_SCENE && entry.loaded) === true && workspace.entities.length > 0);
        const edited = workspace?.entities.find(summary => summary.name === EDITED_ENTITY);
        expect(opened && workspace !== undefined && edited !== undefined, `the workspace holds the app's own scene ${START_SCENE} with ${EDITED_ENTITY} (${workspace?.entities.length} entities)`);
        if (workspace === undefined || edited === undefined) return;
        await workspaceIdle(workspace);
        await project.play.togglePlay();
        const ran = project.play.mode === "play" && await eventuallyHasEntityNamed(project, START_SCREEN_ENTITY);
        await project.play.togglePlay();
        const stopped = project.play.mode === "edit" && !(await namesOf(project)).includes(START_SCREEN_ENTITY);
        expect(ran && stopped, `in play the inner app runs and shows its start screen; stop restores its scene (${project.play.stateText})`);
        const before = await editedText(project, edited.entity);
        await workspace.setFields([{entity: edited.entity, typeName: EDITED_TYPE, key: EDITED_KEY, before: before as string, after: EDITED_TEXT, entityShape: HOLDS_NO_ENTITIES}], EDIT_LABEL);
        await workspaceIdle(workspace);
        expect(await editedText(project, edited.entity) === EDITED_TEXT && workspace.undo.undoLabel === EDIT_LABEL, `the workspace edits ${EDITED_ENTITY}'s ${EDITED_TYPE}.${EDITED_KEY} in the inner app's world`);
        const sessionBefore = workspace.session;
        await builds.changeNext(server, EDITOR_APP);
        const touchedAt = new Date();
        utimesSync(TOUCHED_SCRIPT, touchedAt, touchedAt);
        const reloaded = await waitUntil(() => lineCount(project, RELOADED_LINE) !== undefined && workspace.session !== sessionBefore);
        const carried = lineCount(project, RELOADED_LINE);
        const reloadedEntity = workspace.entities.find(summary => summary.name === EDITED_ENTITY)?.entity;
        const kept = reloadedEntity === undefined ? undefined : await editedText(project, reloadedEntity);
        expect(reloaded && carried === loaded && kept === EDITED_TEXT, `a changed build after touching a script hot-reloads only the inner world, carrying the edit over (${carried} of ${loaded} entities, ${JSON.stringify(kept)})`);
        await workspace.undoLast();
        const undone = reloadedEntity === undefined ? undefined : await editedText(project, reloadedEntity);
        expect(undone === before, `undo after the reload restores ${EDITED_TYPE}.${EDITED_KEY} (${JSON.stringify(undone)})`);
        const errors = project.console.log.entries.filter(entry => entry.level === "error").map(entry => entry.text);
        expect(errors.length === 0, `no errors in the outer app's console (${JSON.stringify(errors)})`);
    } finally {
        withdrawHost();
    }
}

async function shownEntityCount(project: EditorAppProject): Promise<number> {
    const counter = (await project.request({op: "listEntities"})).entities.find(entity => entity.name === HIERARCHY_COUNT_ENTITY);
    if (counter === undefined) return 0;
    const text = (await project.request({op: "getEntity", entity: counter.entity})).components.find(component => component.typeName === COUNT_TEXT_TYPE)?.fields[COUNT_TEXT_KEY];
    const digits = typeof text === "string" ? HIERARCHY_COUNT.exec(text) : null;
    return digits === null ? 0 : Number(digits[0]);
}

async function eventuallyShownEntityCount(project: EditorAppProject): Promise<number> {
    const deadline = performance.now() + TIMEOUT_MS;
    for (;;) {
        const count = await shownEntityCount(project);
        if (count > 0 || performance.now() > deadline) return count;
        await sleep(REQUEST_POLL_INTERVAL_MS);
    }
}

async function verifyNestedProject(server: ProjectServer, inspector: InspectorTestWorld): Promise<void> {
    const project = inspector.project;
    inspector.world.resources.insert(LaunchParameters.fromQuery(new URLSearchParams({[NESTED_PROJECT_PARAMETER]: NESTED_PROJECT}).toString()));
    const launchQueries: unknown[] = [];
    const withdrawHost = provideProjectWorldHost(recordingLaunchQueries(terminalProjectWorldHost(server), launchQueries));
    try {
        const opening = await projectOpenerOf(inspector.world, project).open(EDITOR_APP);
        expect(opening.kind === "opened" && launchQueries[0] === NESTED_LAUNCH_QUERY, `with a nested project the inner app is launched one level deep to open ${NESTED_PROJECT} (${JSON.stringify(launchQueries[0])})`);
        const workspace = project.workspace;
        const opened = await waitUntil(() => workspace !== undefined && workspace.entities.length > 0);
        if (!opened || workspace === undefined) {
            expect(false, "the workspace holds the inner app's scene");
            return;
        }
        await workspaceIdle(workspace);
        await project.play.togglePlay();
        const shown = project.play.mode === "play" ? await eventuallyShownEntityCount(project) : 0;
        expect(shown > 0, `in play the inner app opens ${NESTED_PROJECT} through the project server its launcher relays, and that world runs two levels deep (${shown} entities in the inner app's Hierarchy)`);
        await project.play.togglePlay();
        const errors = project.console.log.entries.filter(entry => entry.level === "error").map(entry => entry.text);
        expect(errors.length === 0, `no errors in the outer app's console with three levels running (${JSON.stringify(errors)})`);
    } finally {
        withdrawHost();
    }
}

async function withAppInspector(backend: RenderBackendKind, verify: (inspector: InspectorTestWorld) => Promise<void>): Promise<void> {
    const inspector = new InspectorTestWorld(new MemoryPlatform());
    insertRenderBackendMarker(inspector.world, backend);
    try {
        await verify(inspector);
    } finally {
        inspector.dispose();
    }
}

async function main(): Promise<void> {
    if (skippedWithoutProjectBuilds()) return;
    const builds = new ChangedBuilds(), server = createBuildingProjectServer({startToolchainServer: builds.startToolchainServer, nestedProjectOrNone: NESTED_PROJECT});
    try {
        await withAppInspector(SELF_HOSTING_BACKEND, inspector => verifySelfHosting(server, builds, inspector.project, inspector));
        await withAppInspector(TERMINAL_BACKEND, inspector => verifyNestedProject(server, inspector));
    } catch (error) {
        expect(false, `editor app self-hosting: ${stackOf(error)}`);
    } finally {
        server.close();
    }
    finishTest("editor app self-hosting");
}

void main();
