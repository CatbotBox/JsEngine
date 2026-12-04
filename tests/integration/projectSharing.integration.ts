import {cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "fs";
import {basename, dirname, join, resolve} from "path";
import {createProjectServer, listenForSharedEditors, ProjectShare, SharedBuilds} from "../../src/editor/desktop";
import type {ProjectServer, ShareListener} from "../../src/editor/desktop";
import type {EditorAppProject, EditorAppProjectSession} from "../../src/editor/app/scripts/editorAppProject";
import {InspectorTestWorld} from "../../src/editor/app/scripts/inspectorTestHarness";
import {projectOpenerOf} from "../../src/editor/app/scripts/projectSessionOpening";
import type {EditorWorkspace} from "../../src/editor/model/editorWorkspace";
import {writeExpectingVersion} from "../../src/editor/model/fileConflicts";
import {LoadedFileVersions, readVersionedText} from "../../src/editor/model/loadedFileVersions";
import {pairedConnection} from "../../src/editor/model/projectServerPairing";
import {provideProjectWorldHost} from "../../src/editor/model/providedProjectWorldHost";
import {MemoryEditorStorage} from "../../src/editor/model/memoryEditorStorage";
import {editorKeyValueStorage} from "../../src/editor/model/recentProjects";
import {ProjectServerAccess, SHARE_TOKENS_KEY} from "../../src/editor/project/projectServerAccess";
import {CollabRole} from "../../src/editor/project/collabProtocol";
import {HTTP_UNAUTHORIZED, isBuildSuccess, PROJECT_EVENT_FILES_CHANGED} from "../../src/editor/project/projectServerApi";
import type {BuildProjectResult, FilesChangedEvent} from "../../src/editor/project/projectServerApi";
import type {ProjectServerClient} from "../../src/editor/project/projectServerClient";
import {PROJECT_MANIFEST_FILE} from "../../src/engine/project/projectManifest";
import {insertRenderBackendMarker} from "../../src/engine/rendering";
import {MemoryPlatform} from "../../src/engine/testing";
import {UiVectorFieldState} from "../../src/engine/ui";
import type {Entity} from "../../src/engine/core";
import {createTerminalProjectServer, remoteProjectServerFetch, remoteProjectWorldHost} from "../../src/toolchain/launch/terminalEditorHost";

const ROOT = resolve(__dirname, "..", "..");
const DIST_FLAG = "--dist";
const FIXTURE_PARENT = join(ROOT, "dist");
const FIXTURE_PREFIX = "projectSharing-";
const FIXTURE_REMOVAL_RETRIES = 5;
const SOURCE_PROJECT = join(ROOT, "demo", "2d");
const SKIPPED_FOLDERS: ReadonlySet<string> = new Set(["generated", ".jsengine"]);
const TEST_SUFFIX = ".test.ts";
const LOOPBACK = "127.0.0.1";
const ANY_FREE_PORT = 0;
const HTTP_NOT_FOUND = 404;
const SCENE_PATH = "scenes/main.scene.json";
const SCENE_TEXT = "{\"entities\": []}\n";
const EDITED_TEXT = "{\"entities\": [\"remote\"]}\n";
const OWNER_TEXT = "{\"entities\": [\"owner\"]}\n";
const WRONG_CODE = "WRNG-WRNG-2222";
const PROJECT_NAME = "JsEngine 2D demo";
const EDITED_ENTITY = "cross1";
const VECTOR_TYPE_NAME = "LocalPosition";
const VECTOR_KEY = "xyz";
const VECTOR_AXES = 3;
const X_AXIS = 0;
const TYPED_AXIS_TEXT = "3";
const WRITTEN_AXIS = 3;
const CELLS_TARGET = {target: "web", backend: "cells"} as const;
const POLL_INTERVAL_MS = 20;
const EVENT_TIMEOUT_MS = 10_000;
const WORKSPACE_TIMEOUT_MS = 60_000;

interface SavedEntity {
    readonly name: string;
    readonly components: {readonly [typeName: string]: {readonly [key: string]: unknown}};
}

interface Shared {
    readonly server: ProjectServer;
    readonly share: ProjectShare;
    readonly listener: ShareListener;
    readonly origin: string;
}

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

async function waitUntil(condition: () => boolean, timeoutMs: number, step: () => void = () => undefined): Promise<boolean> {
    const deadline = performance.now() + timeoutMs;
    while (!condition()) {
        if (performance.now() > deadline) return false;
        await sleep(POLL_INTERVAL_MS);
        step();
    }
    return true;
}

function errorText(error: unknown): string {
    return error instanceof Error ? error.stack ?? error.message : String(error);
}

async function messageOf(work: Promise<unknown>): Promise<string> {
    try {
        await work;
        return "";
    } catch (error) {
        return error instanceof Error ? error.message : String(error);
    }
}

async function shareOf(server: ProjectServer, folder: string): Promise<Shared> {
    const opened = await server.openProject(folder);
    const share = new ProjectShare({server, projectId: opened.id, builds: SharedBuilds.Refused, isLocalAddress: () => false});
    const listener = await listenForSharedEditors({host: LOOPBACK, port: ANY_FREE_PORT, share, respondToSite: async () => new Response("Not found", {status: HTTP_NOT_FOUND})});
    return {server, share, listener, origin: `http://${LOOPBACK}:${listener.port}`};
}

function writeFixture(folder: string): void {
    const files: Readonly<Record<string, string>> = {[PROJECT_MANIFEST_FILE]: JSON.stringify({name: "Shared fixture", startScene: SCENE_PATH}), [SCENE_PATH]: SCENE_TEXT};
    for (const [path, text] of Object.entries(files)) {
        const target = join(folder, ...path.split("/"));
        mkdirSync(dirname(target), {recursive: true});
        writeFileSync(target, text);
    }
}

async function pairedClient(shared: Shared, storage: MemoryEditorStorage): Promise<{readonly access: ProjectServerAccess, readonly client: ProjectServerClient | undefined}> {
    const access = new ProjectServerAccess(remoteProjectServerFetch(shared.origin), shared.origin, editorKeyValueStorage(storage));
    const unpaired = await pairedConnection(access, undefined);
    expect(unpaired.kind === "needsPairing", `an unpaired client on another machine is asked for the pairing code (${unpaired.kind})`);
    const wrong = await pairedConnection(access, WRONG_CODE);
    expect(wrong.kind === "needsPairing" && wrong.problem.startsWith("Could not pair: that pairing code is wrong"), `a wrong code is refused with the reason (${JSON.stringify(wrong)})`);
    const code = shared.share.pairingCode.code;
    const connection = await pairedConnection(access, code);
    expect(connection.kind === "connected" && connection.client.sharedProjectOnly && !connection.client.capabilities.build, "the owner's code pairs, and the server says it shares one project without builds");
    const reuse = await pairedConnection(new ProjectServerAccess(remoteProjectServerFetch(shared.origin), shared.origin, editorKeyValueStorage(new MemoryEditorStorage())), code);
    expect(reuse.kind === "needsPairing", "the same code does not pair a second client");
    expect(JSON.parse(storage.read(SHARE_TOKENS_KEY) ?? "{}")[shared.origin] !== undefined, "the token is kept under the server's origin");
    return {access, client: connection.kind === "connected" ? connection.client : undefined};
}

async function verifyGuestThroughToken(shared: Shared, folder: string): Promise<void> {
    const access = new ProjectServerAccess(remoteProjectServerFetch(shared.origin), shared.origin, editorKeyValueStorage(new MemoryEditorStorage()));
    const connection = await pairedConnection(access, shared.share.guestPairingCode.code);
    const client = connection.kind === "connected" ? connection.client : undefined;
    expect(client !== undefined && client.role === CollabRole.Guest && !client.capabilities.build, "the guest code pairs a read-only guest that the server tells it may not build");
    if (client === undefined) return;
    const project = await client.shared();
    const events = client.events(project.id);
    try {
        const files = client.files(project.id, basename(folder), events);
        const onDisk = readFileSync(join(folder, ...SCENE_PATH.split("/")), "utf8");
        expect((await files.readText(SCENE_PATH)) === onDisk, "the guest reads the shared scene");
        const refused = await messageOf(files.write(SCENE_PATH, EDITED_TEXT));
        expect(refused.includes("read-only guest") && readFileSync(join(folder, ...SCENE_PATH.split("/")), "utf8") === onDisk, `the server refuses the guest's write over HTTP (${refused})`);
        expect((await messageOf(client.updateEditorSettings(project.id, {gameTarget: CELLS_TARGET}))).includes("read-only guest"), "and its editor settings change");
    } finally {
        events.close();
    }
}

async function verifyEditingThroughToken(folder: string): Promise<void> {
    const shared = await shareOf(createProjectServer({bun: {unavailableReason: "sharing checks build nothing"}, browse: true}), folder);
    try {
        const raw = remoteProjectServerFetch(shared.origin);
        expect((await raw("/__project/capabilities")).status === HTTP_UNAUTHORIZED, "the project API answers 401 over HTTP without a token");
        expect((await raw(`/__project/${shared.share.projectId}/events`)).status === HTTP_UNAUTHORIZED, "the event stream answers 401 without a token");
        const {access, client} = await pairedClient(shared, new MemoryEditorStorage());
        if (client === undefined) return;
        const project = await client.shared();
        expect(project.id === shared.share.projectId && project.validation.ok, `the paired client learns the shared project (${project.path})`);
        expect((await messageOf(client.open(folder))).includes("shares one project"), "opening any folder is refused");
        expect((await messageOf(client.build(project.id))).includes("without builds"), "building is refused");

        const events = client.events(project.id);
        const changed: string[] = [];
        events.on(PROJECT_EVENT_FILES_CHANGED, data => changed.push(...(data as FilesChangedEvent).paths));
        const files = client.files(project.id, basename(folder), events);
        const versions = new LoadedFileVersions();
        const loaded = await readVersionedText(files, SCENE_PATH);
        versions.remember(SCENE_PATH, loaded.version);
        await writeExpectingVersion(files, versions, SCENE_PATH, EDITED_TEXT, versions.of(SCENE_PATH));
        const onDisk = () => readFileSync(join(folder, ...SCENE_PATH.split("/")), "utf8");
        expect(onDisk() === EDITED_TEXT, "the paired client saves the scene with the version it loaded, through its token");
        writeFileSync(join(folder, ...SCENE_PATH.split("/")), OWNER_TEXT);
        expect(await waitUntil(() => changed.includes(SCENE_PATH), EVENT_TIMEOUT_MS), "the paired client hears the owner's change on the event stream");
        const stale = await messageOf(writeExpectingVersion(files, versions, SCENE_PATH, EDITED_TEXT, versions.of(SCENE_PATH)));
        expect(stale.includes("changed on disk") && onDisk() === OWNER_TEXT, `a stale save conflicts instead of overwriting the owner's (${stale})`);
        events.close();
        expect(access.authorizedUrl("/__project/x/worker.js?v=1").includes("token="), "worker URLs carry the token for workers that cannot send headers");
        await verifyGuestThroughToken(shared, folder);
    } finally {
        shared.listener.close();
        shared.server.close();
    }
}

function copyProject(folder: string): void {
    cpSync(SOURCE_PROJECT, folder, {recursive: true, filter: source => !SKIPPED_FOLDERS.has(basename(source)) && !source.endsWith(TEST_SUFFIX)});
}

function workspaceIdle(workspace: EditorWorkspace): Promise<void> {
    return new Promise(done => workspace.whenIdle(done));
}

async function openedWorkspace(project: EditorAppProject): Promise<EditorWorkspace | undefined> {
    const opened = await waitUntil(() => (project.workspace?.entities.length ?? 0) > 0 && project.workspace?.scenes.activeTab.scenes.some(entry => entry.loaded) === true, WORKSPACE_TIMEOUT_MS);
    const workspace = project.workspace;
    if (!opened || workspace === undefined) return undefined;
    await workspaceIdle(workspace);
    return workspace;
}

function vectorAxes(inspector: InspectorTestWorld): readonly Entity[] {
    const vector = inspector.panel.fields.find(field => field.typeName === VECTOR_TYPE_NAME && field.key === VECTOR_KEY)?.binding.drawer.widgets[0];
    return vector === undefined || !inspector.world.entityManager.exists(vector) ? [] : inspector.component(vector, UiVectorFieldState).values;
}

function savedXOf(folder: string): unknown {
    const scene = JSON.parse(readFileSync(join(folder, ...SCENE_PATH.split("/")), "utf8")) as {readonly entities: readonly SavedEntity[]};
    const xyz = scene.entities.find(entity => entity.name === EDITED_ENTITY)?.components[VECTOR_TYPE_NAME]?.[VECTOR_KEY];
    return Array.isArray(xyz) ? xyz[X_AXIS] : undefined;
}

async function ownerBuildForCells(server: ProjectServer, projectId: string): Promise<BuildProjectResult> {
    const response = await server.handle(new Request(`http://localhost/__project/${projectId}/build`, {method: "POST", body: JSON.stringify({gameTarget: CELLS_TARGET})}));
    return await response.json() as BuildProjectResult;
}

async function editRemotelyInTheTerminalApp(shared: Shared, folder: string, inspector: InspectorTestWorld, session: EditorAppProjectSession): Promise<void> {
    const project = inspector.project;
    const workspace = await openedWorkspace(project);
    const edited = (await session.request({op: "listEntities"})).entities.find(summary => summary.name === EDITED_ENTITY);
    expect(workspace !== undefined && edited !== undefined, `the remote app opens ${SCENE_PATH} in a workspace holding ${EDITED_ENTITY}`);
    if (workspace === undefined || edited === undefined) return;
    workspace.select([edited.entity]);
    const shown = await waitUntil(() => vectorAxes(inspector).length === VECTOR_AXES, WORKSPACE_TIMEOUT_MS, () => inspector.world.step());
    expect(shown, `the remote app's inspector shows ${EDITED_ENTITY}'s position`);
    if (!shown) return;
    await inspector.typeAndSubmit(vectorAxes(inspector)[X_AXIS], TYPED_AXIS_TEXT);
    await workspaceIdle(workspace);
    const saved = await workspace.scenes.save();
    expect(saved && savedXOf(folder) === WRITTEN_AXIS, `saving in the remote app writes ${EDITED_ENTITY}'s new x into the owner's ${SCENE_PATH} (${String(savedXOf(folder))})`);
    expect(shared.share.pairingCode.code.length > 0, "the share keeps a fresh code for the next editor");
}

async function verifyTerminalConnect(folder: string): Promise<void> {
    const shared = await shareOf(createTerminalProjectServer(), folder);
    const withdrawHost = provideProjectWorldHost(remoteProjectWorldHost(shared.origin));
    const inspector = new InspectorTestWorld(new MemoryPlatform());
    insertRenderBackendMarker(inspector.world, "cells");
    try {
        const built = await ownerBuildForCells(shared.server, shared.share.projectId);
        expect(isBuildSuccess(built), `the owner's editor builds the project for cells (${JSON.stringify(isBuildSuccess(built) ? built.gameTarget : built.errors)})`);
        const project = inspector.project;
        const opener = projectOpenerOf(inspector.world, project);
        const probe = await opener.probe?.();
        expect(probe?.kind === "shared" && probe.label === shared.origin, `the terminal app sees a shared server at ${shared.origin} (${JSON.stringify(probe)})`);
        const unpaired = await opener.open(shared.origin);
        expect(unpaired.kind === "needsPairing", `opening without a code asks for pairing (${JSON.stringify(unpaired)})`);
        const opening = await opener.open(shared.origin, shared.share.pairingCode.code);
        expect(opening.kind === "opened" && opening.name === PROJECT_NAME && opening.path === shared.origin, `jsengine edit --connect pairs and opens the shared project through the owner's last build (${JSON.stringify(opening)})`);
        expect(JSON.parse(project.storage.read(SHARE_TOKENS_KEY) ?? "{}")[shared.origin] !== undefined, "the terminal app keeps the token in its storage per server origin");
        const session = project.session;
        if (opening.kind !== "opened" || session === undefined) return;
        const entities = (await session.request({op: "listEntities"})).entities;
        expect(entities.length > 0, `the shared project's world runs in a worker from the fetched bundle (${entities.length} entities)`);
        await editRemotelyInTheTerminalApp(shared, folder, inspector, session);
        const errors = project.console.log.entries.filter(entry => entry.level === "error").map(entry => entry.text);
        expect(errors.length === 0, `no errors in the remote app's console (${JSON.stringify(errors)})`);
    } finally {
        inspector.dispose();
        withdrawHost();
        shared.listener.close();
        shared.server.close();
    }
}

async function withFixture(prefix: string, fill: (folder: string) => void, verify: (folder: string) => Promise<void>): Promise<void> {
    mkdirSync(FIXTURE_PARENT, {recursive: true});
    const folder = mkdtempSync(join(FIXTURE_PARENT, FIXTURE_PREFIX + prefix));
    fill(folder);
    try {
        await verify(folder);
    } catch (error) {
        expect(false, `${prefix}: ${errorText(error)}`);
    } finally {
        rmSync(folder, {recursive: true, force: true, maxRetries: FIXTURE_REMOVAL_RETRIES});
    }
}

async function main(): Promise<void> {
    await withFixture("token-", writeFixture, verifyEditingThroughToken);
    if (typeof (globalThis as {Worker?: unknown}).Worker !== "function" || process.versions.bun === undefined) log("terminal --connect check: skipped, the terminal editor runs its project worker under bun only");
    else if (process.argv.includes(DIST_FLAG)) log("terminal --connect check: skipped, a built site holds no project bundles");
    else await withFixture("connect-", copyProject, verifyTerminalConnect);
    if (failures > 0) {
        console.error(`${failures} project sharing failures`);
        process.exit(1);
    }
    log("project sharing OK");
    process.exit(0);
}

void main();
