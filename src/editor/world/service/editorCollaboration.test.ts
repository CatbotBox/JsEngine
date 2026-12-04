import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import type {Entity} from "../../../engine/core";
import {PROJECT_MANIFEST_FILE} from "../../../engine/project/projectManifest";
import {parseSceneDocument, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../../engine/scene";
import {MemoryCollabLink} from "../../project/collabChannels";
import {CollabRoom} from "../../project/collabRoom";
import {HttpProjectFileSystem} from "../../project/httpProjectFileSystem";
import {projectApiUrl} from "../../project/projectServerApi";
import {ServerEventStream} from "../../project/serverEvents";
import {CollabSession} from "../../model/collabSession";
import type {EditorSession} from "../../model/editorSession";
import {DEFAULT_ENTITY_NAME, EditorWorkspace} from "../../model/editorWorkspace";
import {memoryWorkspaceServices, RecordingEditorPrompts} from "../../model/editorWorkspaceTestHarness";
import {FAKE_PROJECT_ID, FakeProjectServer} from "../../model/fakeProjectServer";
import {reactToChangedFiles} from "../../model/projectFileReactions";
import type {WorkspaceCollaborationFactory} from "../../model/workspaceCollaboration";
import type {EditorEntitySummary} from "../../editorProtocol";
import {ask, byName, disposeEditorWorlds, editorWorld, fieldsOf, sleep} from "./editorServiceTestHarness";
import type {Harnessed} from "./editorServiceTestHarness";

const LEVEL_PATH = "scenes/level.scene.json";
const OTHER_PATH = "scenes/other.scene.json";
const OTHER_TEXT = JSON.stringify({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [{id: 1, name: "Rock", enabled: true, components: {}}]});
const PROJECT_NAME = "Game";
const ROOT_LABEL = "game";
const EVENT_RETRY_DELAY_MS = 5;
const QUIET_TIMEOUT_MS = 5_000;
const QUIET_POLL_MS = 5;
const QUIET_ROUNDS = 3;
const POSITION = "LocalPosition";
const XYZ = "xyz";

const LEVEL_TEXT = JSON.stringify({
    format: SCENE_DOCUMENT_FORMAT,
    version: SCENE_DOCUMENT_VERSION,
    entities: [
        {id: 1, name: "Level", enabled: true, components: {LocalPosition: {xyz: [0, 0, 0]}}},
        {id: 2, name: "Door", enabled: true, components: {LocalPosition: {xyz: [1, 0, 0]}, Parent: {entity: 1}}},
        {id: 3, name: "Lamp", enabled: true, components: {LocalPosition: {xyz: [4, 2, 0]}}},
    ],
}, null, 2);

interface Client {
    readonly name: string;
    readonly harnessed: Harnessed;
    readonly workspace: EditorWorkspace;
    readonly session: CollabSession;
    readonly link: MemoryCollabLink;
    readonly prompts: RecordingEditorPrompts;
}

const cleanups: (() => void)[] = [];

afterEach(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
    disposeEditorWorlds();
});

function sharedProject(): FakeProjectServer {
    const server = new FakeProjectServer();
    server.files.set(PROJECT_MANIFEST_FILE, new TextEncoder().encode(JSON.stringify({name: PROJECT_NAME, startScene: LEVEL_PATH})));
    server.files.set(LEVEL_PATH, new TextEncoder().encode(LEVEL_TEXT));
    return server;
}

async function join(server: FakeProjectServer, room: CollabRoom, name: string): Promise<Client> {
    const harnessed = editorWorld();
    const events = new ServerEventStream(projectApiUrl(`${FAKE_PROJECT_ID}/events`), {fetch: server.fetch, retryDelayMs: EVENT_RETRY_DELAY_MS});
    const files = new HttpProjectFileSystem({projectId: FAKE_PROJECT_ID, rootLabel: ROOT_LABEL, fetch: server.fetch, events});
    const link = new MemoryCollabLink(room);
    let attached: CollabSession | undefined;
    const collaboration: WorkspaceCollaborationFactory = {attach: workspace => attached = new CollabSession(workspace, {open: link.open, name})};
    const session: EditorSession = {client: harnessed.client, events: {onEvent: () => () => undefined}, files, project: {name: PROJECT_NAME, startScene: LEVEL_PATH}, collaboration};
    const prompts = new RecordingEditorPrompts();
    const workspace = new EditorWorkspace(session, {...memoryWorkspaceServices(), prompts});
    const stopReacting = files.onChange(change => reactToChangedFiles(workspace, change.paths));
    cleanups.push(() => {
        stopReacting();
        events.close();
        workspace.stop();
    });
    const collabSession = attached!;
    expect(await collabSession.whenConnected()).toBe(true);
    await workspace.loadSchemas();
    await workspace.scenes.openStartScene();
    const client: Client = {name, harnessed, workspace, session: collabSession, link, prompts};
    await quiet([client]);
    return client;
}

async function flushed(client: Client): Promise<void> {
    await client.workspace.run(async () => undefined);
}

async function quiet(clients: readonly Client[]): Promise<void> {
    const deadline = performance.now() + QUIET_TIMEOUT_MS;
    let rounds = 0;
    while (rounds < QUIET_ROUNDS) {
        if (performance.now() > deadline) throw new Error(`the collaboration session did not settle: ${clients.map(client => `${client.name} idle ${client.session.idle}`).join(", ")}`);
        await sleep(QUIET_POLL_MS);
        for (const client of clients) await flushed(client);
        rounds = clients.every(client => client.session.idle) ? rounds + 1 : 0;
    }
}

async function snapshotOf(client: Client): Promise<string> {
    return (await ask(client.harnessed, {op: "exportSnapshot"})).documentText;
}

async function expectConverged(clients: readonly Client[]): Promise<void> {
    await quiet(clients);
    const [first, ...others] = await Promise.all(clients.map(snapshotOf));
    for (const other of others) expect(other).toBe(first);
}

async function summaries(client: Client): Promise<readonly EditorEntitySummary[]> {
    return (await ask(client.harnessed, {op: "listEntities"})).entities;
}

async function entityNamed(client: Client, name: string): Promise<Entity> {
    const found = byName(await summaries(client), name);
    if (found === undefined) throw new Error(`${client.name} has no entity named ${name}`);
    return found.entity;
}

async function namesIn(client: Client): Promise<(string | null)[]> {
    return (await summaries(client)).map(summary => summary.name);
}

async function positionOf(client: Client, name: string): Promise<unknown> {
    return fieldsOf(await ask(client.harnessed, {op: "getEntity", entity: await entityNamed(client, name)}), POSITION)?.[XYZ];
}

async function moveTo(client: Client, name: string, xyz: readonly number[]): Promise<void> {
    const entity = await entityNamed(client, name);
    const before = (await positionOf(client, name)) as number[];
    await client.workspace.setFields([{entity, typeName: POSITION, key: XYZ, before, after: [...xyz], entityShape: false}], "Move");
}

async function twoClients(): Promise<{readonly server: FakeProjectServer, readonly room: CollabRoom, readonly a: Client, readonly b: Client}> {
    const server = sharedProject();
    const room = new CollabRoom();
    const a = await join(server, room, "Ana");
    const b = await join(server, room, "Ben");
    return {server, room, a, b};
}

describe("collaborative editing over one room", () => {
    test("both editors see each other, and a selection shows up as the other's marker", async () => {
        const {a, b} = await twoClients();
        await quiet([a, b]);
        expect(a.session.members.map(member => member.name)).toEqual(["Ana", "Ben"]);
        b.workspace.select([await entityNamed(b, "Door")]);
        await quiet([a, b]);
        expect(await waitFor(() => a.session.selectorsOf(LEVEL_PATH, 2).map(member => member.name).join() === "Ben")).toBe(true);
        expect(a.session.selectorsOf(LEVEL_PATH, 3)).toEqual([]);
    });

    test("concurrent edits of the same field end in server order and the editors converge", async () => {
        const {a, b} = await twoClients();
        a.link.hold();
        b.link.hold();
        await a.workspace.rename(await entityNamed(a, "Door"), "Gate");
        await moveTo(a, "Lamp", [9, 9, 0]);
        await b.workspace.rename(await entityNamed(b, "Door"), "Portal");
        await moveTo(b, "Level", [0, 5, 0]);
        a.link.release();
        b.link.release();
        await expectConverged([a, b]);
        expect(await namesIn(a)).toEqual(["Level", "Portal", "Lamp"]);
        expect(await positionOf(b, "Lamp")).toEqual([9, 9, 0]);
        expect(await positionOf(a, "Level")).toEqual([0, 5, 0]);
        expect(a.workspace.scenes.activeTab.dirty && b.workspace.scenes.activeTab.dirty).toBe(true);
    });

    test("entities created at the same time get different record ids and the editors converge", async () => {
        const {a, b} = await twoClients();
        await a.workspace.createEmpty(null);
        await b.workspace.createEmpty(null);
        await expectConverged([a, b]);
        a.link.hold();
        b.link.hold();
        await a.workspace.createEmpty(null);
        await b.workspace.createEmpty(null);
        await a.workspace.createEmpty(await entityNamed(a, "Level"));
        a.link.release();
        b.link.release();
        await expectConverged([a, b]);
        const recordIds = (await summaries(a)).map(summary => summary.recordId);
        expect(recordIds.length).toBe(8);
        expect(new Set(recordIds).size).toBe(recordIds.length);
        expect((await namesIn(b)).filter(name => name === DEFAULT_ENTITY_NAME).length).toBe(5);
    });

    test("a reparent stamped before a destroy of the new parent loses the moved entity everywhere", async () => {
        const {a, b} = await twoClients();
        a.link.hold();
        b.link.hold();
        await a.workspace.reparent([await entityNamed(a, "Lamp")], {parent: await entityNamed(a, "Door"), before: null});
        await b.workspace.destroy([await entityNamed(b, "Door")]);
        a.link.release();
        b.link.release();
        await expectConverged([a, b]);
        expect(await namesIn(a)).toEqual(["Level"]);
    });

    test("a reparent stamped after a destroy of the new parent is dropped with a notice and the entity stays", async () => {
        const {a, b} = await twoClients();
        a.link.hold();
        b.link.hold();
        await b.workspace.destroy([await entityNamed(b, "Door")]);
        await a.workspace.reparent([await entityNamed(a, "Lamp")], {parent: await entityNamed(a, "Door"), before: null});
        a.link.release();
        b.link.release();
        await expectConverged([a, b]);
        expect(await namesIn(b)).toEqual(["Level", "Lamp"]);
        expect(a.workspace.consoleLog.entries.some(entry => entry.text.includes("no longer exist"))).toBe(true);
    });

    test("an editor in Play holds the others' edits and applies them on Stop", async () => {
        const {a, b} = await twoClients();
        await a.workspace.setMode("play");
        await b.workspace.rename(await entityNamed(b, "Lamp"), "Torch");
        await quiet([b]);
        await sleep(QUIET_POLL_MS * QUIET_ROUNDS);
        expect(await namesIn(a)).toEqual(["Level", "Door", "Lamp"]);
        await a.workspace.setMode("edit");
        await expectConverged([a, b]);
        expect(await namesIn(a)).toEqual(["Level", "Door", "Torch"]);
    });

    test("edits to a scene in another tab wait there and apply when the tab comes back", async () => {
        const {server, a, b} = await twoClients();
        server.files.set(OTHER_PATH, new TextEncoder().encode(OTHER_TEXT));
        await a.workspace.scenes.openScene(OTHER_PATH);
        expect(await namesIn(a)).toEqual(["Rock"]);
        await b.workspace.rename(await entityNamed(b, "Lamp"), "Torch");
        await moveTo(b, "Door", [2, 3, 0]);
        await quiet([a, b]);
        expect(await namesIn(a)).toEqual(["Rock"]);
        expect(await a.workspace.scenes.activate(a.workspace.scenes.tabs.tabs[0])).toBe(true);
        await expectConverged([a, b]);
        expect(await namesIn(a)).toEqual(["Level", "Door", "Torch"]);
    });

    test("undoing an own edit sends the inverse to the others", async () => {
        const {a, b} = await twoClients();
        await a.workspace.destroy([await entityNamed(a, "Door")]);
        await expectConverged([a, b]);
        expect(await namesIn(b)).toEqual(["Level", "Lamp"]);
        await a.workspace.undoLast();
        await expectConverged([a, b]);
        const door = (await summaries(b)).find(summary => summary.name === "Door");
        expect([door?.recordId, door?.parent]).toEqual([2, await entityNamed(b, "Level")]);
    });

    test("a late joiner replays the unsaved edits, and after a save loads them from disk", async () => {
        const {server, room, a, b} = await twoClients();
        await a.workspace.rename(await entityNamed(a, "Door"), "Gate");
        await b.workspace.createEmpty(await entityNamed(b, "Level"));
        await moveTo(b, "Lamp", [7, 0, 0]);
        await quiet([a, b]);
        const c = await join(server, room, "Cy");
        await expectConverged([a, b, c]);
        expect(await namesIn(c)).toEqual(["Level", "Gate", "Lamp", DEFAULT_ENTITY_NAME]);
        expect(c.workspace.scenes.activeTab.dirty).toBe(true);

        expect(await a.workspace.scenes.save()).toBe(true);
        await quiet([a, b, c]);
        expect(room.loggedOperationCount(LEVEL_PATH)).toBe(0);
        expect(b.workspace.scenes.activeTab.dirty).toBe(false);
        expect(b.workspace.status.text.includes("changed on disk")).toBe(false);
        expect(parseSceneDocument(server.text(LEVEL_PATH)!).entities.map(record => record.name)).toEqual(["Level", "Gate", "Lamp", DEFAULT_ENTITY_NAME]);

        await b.workspace.rename(await entityNamed(b, "Lamp"), "Torch");
        const d = await join(server, room, "Dee");
        await expectConverged([a, b, c, d]);
        expect(await namesIn(d)).toEqual(["Level", "Gate", "Torch", DEFAULT_ENTITY_NAME]);
        expect(await b.workspace.scenes.save()).toBe(true);
        expect(b.prompts.askedTitles).toEqual([]);
    });
});

async function waitFor(condition: () => boolean): Promise<boolean> {
    const deadline = performance.now() + QUIET_TIMEOUT_MS;
    while (!condition()) {
        if (performance.now() > deadline) return false;
        await sleep(QUIET_POLL_MS);
    }
    return true;
}
