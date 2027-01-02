import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import {Component, Resource} from "../../../engine/core";
import type {Entity} from "../../../engine/core";
import {NULL_ENTITY} from "../../../engine/core/entity";
import type {NetworkLinkSettings} from "../../../engine/network";
import {PROJECT_MANIFEST_FILE} from "../../../engine/project/projectManifest";
import {componentSchema, parseSceneDocument, resourceSchema} from "../../../engine/scene";
import type {PrefabAsset, SceneEntityRecord, SceneJsonObject, SceneJsonValue} from "../../../engine/scene";
import {CollabRole, MAX_CHAT_TEXT_LENGTH, SESSION_EDITORS_EVENT} from "../../project/collabProtocol";
import type {CollabEditorsEvent} from "../../project/collabProtocol";
import {CollabRoom, GUEST_EDITS_REFUSED, LOST_MEMBERS_REJOIN_TIME_MS} from "../../project/collabRoom";
import type {CollabJoinOptions} from "../../project/collabRoom";
import {CollabTestLink, TEST_SESSION_URL} from "../../project/collabTestLink";
import {HttpProjectFileSystem, NO_ANSWER} from "../../project/httpProjectFileSystem";
import {projectApiUrl} from "../../project/projectServerApi";
import {ServerEventStream} from "../../project/serverEvents";
import {SHARING_ENDED} from "../../project/sharingApi";
import {CollabSession, FIRST_REJOIN_DELAY_MS, LOST_SESSION, REJOINED_SESSION, SAVE_WITH_NEW_CODE} from "../../model/collabSession";
import type {CollabPresenceSource} from "../../model/collabSession";
import {DISPLAY_NAME_STORAGE_KEY} from "../../model/displayName";
import {DEFAULT_ENTITY_NAME, EditorWorkspace} from "../../model/editorWorkspace";
import {RecordingEditorPrompts} from "../../model/editorWorkspaceTestHarness";
import {FAKE_PROJECT_ID, FakeProjectServer} from "../../model/fakeProjectServer";
import {MemoryEditorStorage} from "../../model/memoryEditorStorage";
import {ChangeKeeping} from "../../model/changeKeeping";
import {KeptChangeRecords} from "../../model/keptChangeRecords";
import {SharedSaves} from "../../model/sharedSavesTestHarness";
import type {OpenedSaves} from "../../model/sharedSavesTestHarness";
import {reactToChangedFiles} from "../../model/projectFileReactions";
import type {WorkspaceCollaborationFactory} from "../../model/workspaceCollaboration";
import {READ_ONLY_GUEST_REASON} from "../../model/guestAccess";
import type {EditorEntitySummary, EditorMode, EditorOp, EditorRequest, EditorResultOf} from "../../editorProtocol";
import {ask, byName, childrenOf, disposeEditorWorlds, editorWorld, entityNames, eventsOf, fieldsOf, LEVEL_PATH, OTHER_PATH, placed, savedSceneText, sleep, workspaceOver} from "./editorServiceTestHarness";
import type {Harnessed} from "./editorServiceTestHarness";

const CRATE_PATH = "prefabs/crate.prefab.json";
const OTHER_TEXT = savedSceneText(placed("Rock", 0));
const CRATE_TEXT = savedSceneText(placed("Crate", 0), {name: "Lid", components: {LocalPosition: {xyz: [0, 1, 0]}, Parent: {entity: 1}}});
const PROJECT_NAME = "Game";
const WEATHER = "Weather";
const WIND = "wind";
const FOCUS = "focus";
const SWITCH = "Switch";
const MOTOR = "Motor";
const TURRET = "Turret";
const MISSING_PATH = "prefabs/missing.prefab.json";
const SOLO = 1;
const PAIR = 2;
const REJOIN_TIMEOUT_MS = 10_000;
const SEVERAL_REJOIN_ATTEMPTS_MS = 800;
const ROOT_LABEL = "game";
const EVENT_RETRY_DELAY_MS = 5;
const QUIET_TIMEOUT_MS = 5_000;
const QUIET_POLL_MS = 5;
const QUIET_ROUNDS = 3;
const START_MS = 1_700_000_000_000;
const ONE_EDIT_PER_PART = 1;
const MOVES = 5;
const QUICK_TIMEOUT: NetworkLinkSettings = {maxMessageBytes: 1024 * 1024, pingIntervalMs: 50, timeoutMs: 500};
const POSITION = "LocalPosition";
const XYZ = "xyz";

const LEVEL_TEXT = savedSceneText(placed("Level", 0), placed("Door", 1, 1), {name: "Lamp", components: {LocalPosition: {xyz: [4, 2, 0]}}});

interface Client {
    readonly name: string;
    readonly harnessed: Harnessed;
    readonly workspace: EditorWorkspace;
    readonly session: CollabSession;
    readonly link: CollabTestLink;
    readonly prompts: RecordingEditorPrompts;
    readonly storage: MemoryEditorStorage;
    readonly requestedOps: EditorOp[];
}

interface JoinOptions {
    readonly presence?: CollabPresenceSource;
    readonly role?: CollabRole;
    readonly grantedRole?: CollabRole;
    readonly visitorIdOrNone?: CollabJoinOptions["visitorIdOrNone"];
    readonly linkSettings?: NetworkLinkSettings;
}

class Weather extends Resource {
    public static readonly schema = resourceSchema(Weather, WEATHER).number(WIND).entity(FOCUS).build();
    public wind = 0;
    public focus: Entity = NULL_ENTITY;
}

class Switch extends Component {
    public static readonly schema = componentSchema(Switch, SWITCH).entity("lights", {nullable: false}).build();
    public lights: Entity = NULL_ENTITY;
}

class Motor extends Component {
    public static readonly schema = componentSchema(Motor, MOTOR).number("speed").string("label").build();
    public speed = 8;
    public label = "motor";
}

class Turret extends Component {
    public static readonly schema = componentSchema(Turret, TURRET).prefab("shot", {defaultPath: MISSING_PATH}).number("power").build();
    public shot: PrefabAsset | undefined = undefined;
    public power = 1;
}

class EditorCountAnnouncer implements CollabPresenceSource {
    private latest: CollabEditorsEvent | undefined;
    private readonly listeners = new Set<(data: unknown) => void>();

    public announce(count: number): void {
        this.latest = {count, shared: false};
        for (const listener of [...this.listeners]) listener(this.latest);
    }

    public onLatest(eventName: string, listener: (data: unknown) => void): () => void {
        if (eventName !== SESSION_EDITORS_EVENT) return () => undefined;
        this.listeners.add(listener);
        if (this.latest !== undefined) listener(this.latest);
        return () => this.listeners.delete(listener);
    }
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
    server.files.set(OTHER_PATH, new TextEncoder().encode(OTHER_TEXT));
    server.files.set(CRATE_PATH, new TextEncoder().encode(CRATE_TEXT));
    return server;
}

async function join(server: FakeProjectServer, room: CollabRoom, name: string, options: JoinOptions = {}): Promise<Client> {
    const events = new ServerEventStream(projectApiUrl(`${FAKE_PROJECT_ID}/events`), {fetch: server.fetch, retryDelayMs: EVENT_RETRY_DELAY_MS});
    const files = new HttpProjectFileSystem({projectId: FAKE_PROJECT_ID, rootLabel: ROOT_LABEL, fetch: server.fetch, events});
    const harnessed = editorWorld(() => undefined, {
        readProjectText: path => files.readText(path),
        register: registry => {
            registry.registerResourceClasses([Weather]);
            registry.registerComponentClass(Switch);
            registry.registerComponentClass(Motor);
            registry.registerComponentClass(Turret);
        },
    });
    const role = options.role ?? CollabRole.Editor;
    const link = new CollabTestLink(room, {role: options.grantedRole ?? role, visitorIdOrNone: options.visitorIdOrNone});
    const requestedOps: EditorOp[] = [];
    const forward = harnessed.client.request.bind(harnessed.client);
    function counted<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>> {
        requestedOps.push(request.op);
        return forward(request);
    }
    harnessed.client.request = counted;
    let attached: CollabSession | undefined;
    const presence = options.presence;
    const collaboration: WorkspaceCollaborationFactory = {attach: workspace => attached = new CollabSession(workspace, {transport: link, url: () => TEST_SESSION_URL, linkSettings: options.linkSettings, name, ...(presence === undefined ? {} : {presence})})};
    const prompts = new RecordingEditorPrompts();
    const storage = new MemoryEditorStorage();
    const workspace = workspaceOver(harnessed, {files, startScene: LEVEL_PATH, storage, prompts}, {collaboration, role});
    const stopReacting = files.onChange(change => reactToChangedFiles(workspace, change));
    cleanups.push(() => {
        stopReacting();
        events.close();
    });
    const collabSession = attached!;
    if (presence === undefined) expect(await collabSession.whenConnected()).toBe(true);
    await workspace.loadSchemas();
    await workspace.scenes.openStartScene();
    const joined: Client = {name, harnessed, workspace, session: collabSession, link, prompts, storage, requestedOps};
    await quiet([joined]);
    return joined;
}

async function startedAgain(client: Client): Promise<Client> {
    const {workspace} = client;
    const harnessed = editorWorld(() => undefined, {
        register: registry => {
            registry.registerResourceClasses([Weather]);
            registry.registerComponentClass(Switch);
            registry.registerComponentClass(Motor);
            registry.registerComponentClass(Turret);
        },
    });
    await workspace.startInNewWorld({...workspace.session, client: harnessed.client, events: eventsOf(harnessed)}, "latest");
    return {...client, harnessed};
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
    return await entityNames(client.harnessed);
}

async function positionOf(client: Client, name: string): Promise<unknown> {
    return fieldsOf(await ask(client.harnessed, {op: "getEntity", entity: await entityNamed(client, name)}), POSITION)?.[XYZ];
}

async function moveTo(client: Client, name: string, xyz: readonly number[]): Promise<void> {
    const entity = await entityNamed(client, name);
    const before = (await positionOf(client, name)) as number[];
    await client.workspace.setFields([{entity, typeName: POSITION, key: XYZ, before, after: [...xyz], entityShape: false}], "Move");
}

async function lampValues(client: Client, typeName: string): Promise<unknown> {
    return fieldsOf(await ask(client.harnessed, {op: "getEntity", entity: await entityNamed(client, "Lamp")}), typeName);
}

async function changeLamp(client: Client, typeName: string, key: string, before: SceneJsonValue, after: SceneJsonValue): Promise<void> {
    await client.workspace.setFields([{entity: await entityNamed(client, "Lamp"), typeName, key, before, after, entityShape: false}], "Change Lamp");
}

async function twoClientsWithLampHolding(typeName: string, values: SceneJsonObject): Promise<{readonly a: Client, readonly b: Client}> {
    const {a, b} = await twoClients();
    await a.workspace.addComponent([await entityNamed(a, "Lamp")], typeName, values);
    await expectConverged([a, b]);
    return {a, b};
}

async function twoClients(): Promise<{readonly server: FakeProjectServer, readonly room: CollabRoom, readonly a: Client, readonly b: Client}> {
    const server = sharedProject();
    const room = new CollabRoom();
    const a = await join(server, room, "Ana");
    const b = await join(server, room, "Ben");
    return {server, room, a, b};
}

describe("read-only guests and chat in the room", () => {
    test("a guest follows an editor's edits and plays locally, while its own edits are refused here and never reach the room", async () => {
        const server = sharedProject();
        const room = new CollabRoom();
        const ana = await join(server, room, "Ana");
        const gus = await join(server, room, "Gus", {role: CollabRole.Guest});
        await quiet([ana, gus]);
        expect([gus.workspace.readOnly, ana.workspace.readOnly]).toEqual([true, false]);
        expect(ana.session.members.map(member => [member.name, member.role])).toEqual([["Ana", "editor"], ["Gus", "guest"]]);
        await moveTo(ana, "Lamp", [7, 7, 0]);
        await ana.workspace.rename(await entityNamed(ana, "Door"), "Gate");
        await expectConverged([ana, gus]);
        expect([await positionOf(gus, "Lamp"), (await namesIn(gus)).includes("Gate")]).toEqual([[7, 7, 0], true]);
        const logged = room.loggedOperationCount(LEVEL_PATH);
        await moveTo(gus, "Lamp", [1, 1, 1]);
        await gus.workspace.rename(await entityNamed(gus, "Gate"), "Hatch");
        await gus.workspace.createEmpty(null);
        await gus.workspace.destroy([await entityNamed(gus, "Level")]);
        await quiet([ana, gus]);
        expect([await positionOf(gus, "Lamp"), await namesIn(gus)]).toEqual([[7, 7, 0], ["Level", "Gate", "Lamp"]]);
        expect(room.loggedOperationCount(LEVEL_PATH)).toBe(logged);
        expect(gus.workspace.consoleLog.entries.some(entry => entry.text.includes(READ_ONLY_GUEST_REASON))).toBe(true);
        expect([gus.workspace.scenes.activeTab.dirty, gus.workspace.scenes.dirty, await gus.workspace.scenes.save()]).toEqual([true, false, false]);
        expect(new TextDecoder().decode(server.files.get(LEVEL_PATH))).toBe(LEVEL_TEXT);
        await switchMode(gus, "play");
        expect(gus.workspace.mode).toBe("play");
        await switchMode(gus, "edit");
        await expectConverged([ana, gus]);
    });

    test("chat reaches everyone with the sender's name, trims and limits the text, counts unread only for others and greets a late joiner with the history", async () => {
        const {server, room, a, b} = await twoClients();
        expect(a.session.sendChat("  hello  ")).toBe(true);
        expect(a.session.sendChat("   ")).toBe(false);
        expect(b.session.sendChat("x".repeat(MAX_CHAT_TEXT_LENGTH + 10))).toBe(true);
        expect(await waitFor(() => a.session.chat.length === 2 && b.session.chat.length === 2)).toBe(true);
        expect(a.session.chat.map(message => [message.name, message.text.length])).toEqual([["Ana", "hello".length], ["Ben", MAX_CHAT_TEXT_LENGTH]]);
        expect(b.session.chat[0].text).toBe("hello");
        expect([a.session.unreadChat, b.session.unreadChat]).toEqual([1, 1]);
        b.session.markChatRead();
        expect(b.session.unreadChat).toBe(0);
        const gus = await join(server, room, "Gus", {role: CollabRole.Guest});
        expect([gus.session.chat.map(message => message.name), gus.session.unreadChat]).toEqual([["Ana", "Ben"], 0]);
        expect(gus.session.sendChat("guests may talk")).toBe(true);
        expect(await waitFor(() => a.session.chat.length === 3)).toBe(true);
        expect([a.session.chat[2].name, a.session.chat[2].text, a.session.unreadChat]).toEqual(["Gus", "guests may talk", 2]);
    });
});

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

    test("the Scene view gets the bounds of what the other editor selected, also in a world that took over the entities and in a game that was started again", async () => {
        const {a, b} = await twoClients();
        const framed = (client: Client): readonly Entity[] | undefined => client.harnessed.service.sceneFrameInfo("scene")?.bounds.map(bounds => bounds.entity);
        const shows = async (client: Client, names: readonly string[]): Promise<boolean> => {
            const entities = await Promise.all(names.map(name => entityNamed(client, name)));
            return await waitFor(() => framed(client)?.join() === entities.join());
        };
        for (const client of [a, b]) await ask(client.harnessed, {op: "setEditorCamera", view: "scene", position: [0, 0, 0], rotation: [0, 0, 0, 1]});
        b.workspace.select([await entityNamed(b, "Door"), await entityNamed(b, "Lamp")]);
        expect(await shows(a, ["Door", "Lamp"])).toBe(true);
        expect(a.workspace.othersSelections.all.map(({members}) => members.map(member => member.name))).toEqual([["Ben"], ["Ben"]]);
        expect([a.workspace.selection, b.workspace.othersSelections.all]).toEqual([[], []]);
        await ask(a.harnessed, {op: "setOthersSelection", entities: []});
        expect(await shows(a, [])).toBe(true);
        await a.workspace.replaceSession(a.workspace.session, new Map((await summaries(a)).map(({entity}) => [entity, entity])));
        expect(await shows(a, ["Door", "Lamp"])).toBe(true);
        const restarted = await startedAgain(a);
        await quiet([restarted, b]);
        await ask(restarted.harnessed, {op: "setEditorCamera", view: "scene", position: [0, 0, 0], rotation: [0, 0, 0, 1]});
        expect(await shows(restarted, ["Door", "Lamp"])).toBe(true);
        b.workspace.select([await entityNamed(b, "Lamp")]);
        expect(await shows(restarted, ["Lamp"])).toBe(true);
        b.workspace.stop();
        expect(await shows(restarted, [])).toBe(true);
    });

    test("concurrent edits of the same field end in server order and the editors converge", async () => {
        const {a, b} = await twoClients();
        a.link.holdWhatTheRoomSends();
        b.link.holdWhatTheRoomSends();
        await a.workspace.rename(await entityNamed(a, "Door"), "Gate");
        await moveTo(a, "Lamp", [9, 9, 0]);
        await b.workspace.rename(await entityNamed(b, "Door"), "Portal");
        await moveTo(b, "Level", [0, 5, 0]);
        a.link.releaseWhatTheRoomSent();
        b.link.releaseWhatTheRoomSent();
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
        a.link.holdWhatTheRoomSends();
        b.link.holdWhatTheRoomSends();
        await a.workspace.createEmpty(null);
        await b.workspace.createEmpty(null);
        await a.workspace.createEmpty(await entityNamed(a, "Level"));
        a.link.releaseWhatTheRoomSent();
        b.link.releaseWhatTheRoomSent();
        await expectConverged([a, b]);
        const recordIds = (await summaries(a)).map(summary => summary.recordId);
        expect(recordIds.length).toBe(8);
        expect(new Set(recordIds).size).toBe(recordIds.length);
        expect((await namesIn(b)).filter(name => name === DEFAULT_ENTITY_NAME).length).toBe(5);
    });

    test("a reparent stamped before a destroy of the new parent loses the moved entity everywhere", async () => {
        const {a, b} = await twoClients();
        a.link.holdWhatTheRoomSends();
        b.link.holdWhatTheRoomSends();
        await a.workspace.reparent([await entityNamed(a, "Lamp")], {parent: await entityNamed(a, "Door"), before: null});
        await b.workspace.destroy([await entityNamed(b, "Door")]);
        a.link.releaseWhatTheRoomSent();
        b.link.releaseWhatTheRoomSent();
        await expectConverged([a, b]);
        expect(await namesIn(a)).toEqual(["Level"]);
    });

    test("a reparent stamped after a destroy of the new parent is dropped with a notice and the entity stays", async () => {
        const {a, b} = await twoClients();
        a.link.holdWhatTheRoomSends();
        b.link.holdWhatTheRoomSends();
        await b.workspace.destroy([await entityNamed(b, "Door")]);
        await a.workspace.reparent([await entityNamed(a, "Lamp")], {parent: await entityNamed(a, "Door"), before: null});
        a.link.releaseWhatTheRoomSent();
        b.link.releaseWhatTheRoomSent();
        await expectConverged([a, b]);
        expect(await namesIn(b)).toEqual(["Level", "Lamp"]);
        expect(a.workspace.consoleLog.entries.some(entry => entry.text.includes("no longer exist"))).toBe(true);
    });

    test("an editor in Play holds the others' edits and applies them on Stop", async () => {
        const {a, b} = await twoClients();
        await switchMode(a, "play");
        await b.workspace.rename(await entityNamed(b, "Lamp"), "Torch");
        await quiet([b]);
        await sleep(QUIET_POLL_MS * QUIET_ROUNDS);
        expect(await namesIn(a)).toEqual(["Level", "Door", "Lamp"]);
        await switchMode(a, "edit");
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

    test("a save that comes right after its edit leaves nobody's scene with unsaved changes", async () => {
        const {a, b} = await twoClients();
        await a.workspace.rename(await entityNamed(a, "Door"), "Gate");
        await a.workspace.scenes.save();
        await expectConverged([a, b]);
        await b.workspace.run(() => b.workspace.scenes.markShownEdits());
        expect([await namesIn(b), b.workspace.scenes.dirty]).toEqual([["Level", "Gate", "Lamp"], false]);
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

function noticed(client: Client, text: string): boolean {
    return client.workspace.consoleLog.entries.some(entry => entry.text.includes(text));
}

function errorsOf(client: Client): string[] {
    return client.workspace.consoleLog.entries.filter(entry => entry.level === "error").map(entry => entry.text);
}

async function summaryNamed(client: Client, name: string): Promise<EditorEntitySummary> {
    const found = byName(await summaries(client), name);
    if (found === undefined) throw new Error(`${client.name} has no entity named ${name}`);
    return found;
}

async function scenePathOf(client: Client, name: string): Promise<string | null> {
    const listed = await ask(client.harnessed, {op: "listEntities"});
    const summary = byName(listed.entities, name);
    return listed.scenes.find(scene => scene.id === summary?.sceneId)?.path ?? null;
}

async function windOf(client: Client): Promise<unknown> {
    const listed = await ask(client.harnessed, {op: "listSettings"});
    if (!listed.resources.some(resource => resource.typeName === WEATHER)) return undefined;
    return (await ask(client.harnessed, {op: "getResource", typeName: WEATHER})).fields[WIND];
}

async function openOtherScene(clients: readonly Client[]): Promise<void> {
    for (const client of clients) await client.workspace.scenes.openSceneAdditive(OTHER_PATH);
    await quiet(clients);
}

async function dropUntilReconnected(client: Client, whileAway: () => Promise<void>): Promise<void> {
    client.link.unreachable = true;
    client.link.drop();
    expect(await waitFor(() => client.session.rejoining)).toBe(true);
    await whileAway();
    client.link.unreachable = false;
    expect(await waitFor(() => client.session.joined, REJOIN_TIMEOUT_MS)).toBe(true);
}

describe("per-user undo, relayed gaps, rejoin, display names and solo editing", () => {
    test("each editor undoes only its own interleaved edits and the editors converge back to the start", async () => {
        const {a, b} = await twoClients();
        const start = await snapshotOf(a);
        await moveTo(a, "Lamp", [9, 9, 0]);
        await moveTo(b, "Door", [3, 3, 0]);
        await a.workspace.rename(await entityNamed(a, "Level"), "World");
        await b.workspace.rename(await entityNamed(b, "Lamp"), "Torch");
        await expectConverged([a, b]);
        await a.workspace.undoLast();
        await b.workspace.undoLast();
        await expectConverged([a, b]);
        expect(await namesIn(a)).toEqual(["Level", "Door", "Lamp"]);
        expect(await positionOf(b, "Lamp")).toEqual([9, 9, 0]);
        await a.workspace.undoLast();
        await b.workspace.undoLast();
        await expectConverged([a, b]);
        expect(await snapshotOf(b)).toBe(start);
        await a.workspace.redoLast();
        await expectConverged([a, b]);
        expect(await positionOf(b, "Lamp")).toEqual([9, 9, 0]);
        expect([...errorsOf(a), ...errorsOf(b)]).toEqual([]);
    });

    test("an undo step another editor changed since is skipped with a notice, and the history stays usable", async () => {
        const {a, b} = await twoClients();
        await a.workspace.rename(await entityNamed(a, "Door"), "Gate");
        await moveTo(a, "Lamp", [9, 9, 0]);
        await quiet([a, b]);
        await moveTo(b, "Lamp", [5, 5, 0]);
        await quiet([a, b]);
        await a.workspace.undoLast();
        await expectConverged([a, b]);
        expect(await positionOf(a, "Lamp")).toEqual([5, 5, 0]);
        expect(noticed(a, `Skipped undoing "Move": Ben changed it since`)).toBe(true);
        expect([a.workspace.undo.canUndo, a.workspace.undo.canRedo]).toEqual([true, true]);
        await a.workspace.redoLast();
        await a.workspace.undoLast();
        await b.workspace.destroy([await entityNamed(b, "Gate")]);
        await quiet([a, b]);
        await a.workspace.undoLast();
        await expectConverged([a, b]);
        expect(noticed(a, `Skipped undoing "Rename": an entity it changes no longer exists`)).toBe(true);
        expect(await namesIn(a)).toEqual(["Level", "Lamp"]);
        expect(errorsOf(a)).toEqual([]);
        expect(a.workspace.undo.canUndo).toBe(false);
    });

    test("a component reset reaches the other editor, whose undo of a field the reset left alone still works, and so does the undo of the reset", async () => {
        const {a, b} = await twoClientsWithLampHolding(MOTOR, {speed: 5, label: "mine"});
        await changeLamp(b, MOTOR, "speed", 5, 8);
        await expectConverged([a, b]);
        await a.workspace.resetComponent([await entityNamed(a, "Lamp")], MOTOR);
        await expectConverged([a, b]);
        expect(await lampValues(b, MOTOR)).toEqual({speed: 8, label: "motor"});

        await b.workspace.undoLast();
        await expectConverged([a, b]);
        expect(await lampValues(a, MOTOR)).toEqual({speed: 5, label: "motor"});
        await a.workspace.undoLast();
        await expectConverged([a, b]);
        expect(await lampValues(b, MOTOR)).toEqual({speed: 5, label: "mine"});
    });

    test("a component reset that fails leaves the component as it was in both editors and says why", async () => {
        const values = {shot: null, power: 4};
        const {a, b} = await twoClientsWithLampHolding(TURRET, values);
        const {depth} = a.workspace.undo;
        await a.workspace.resetComponent([await entityNamed(a, "Lamp")], TURRET);
        await expectConverged([a, b]);
        expect([await lampValues(a, TURRET), await lampValues(b, TURRET), a.workspace.undo.depth]).toEqual([values, values, depth]);
        expect(a.workspace.status.text.startsWith("Could not reset Turret: ") && a.workspace.status.text.includes(MISSING_PATH)).toBe(true);
    });

    test("undo finds an entity by its record id after another editor deleted and restored it", async () => {
        const {a, b} = await twoClients();
        await a.workspace.rename(await entityNamed(a, "Door"), "Gate");
        await quiet([a, b]);
        const before = await entityNamed(a, "Gate");
        await b.workspace.destroy([await entityNamed(b, "Gate")]);
        await quiet([a, b]);
        await b.workspace.undoLast();
        await expectConverged([a, b]);
        expect(await entityNamed(a, "Gate")).not.toBe(before);
        await a.workspace.undoLast();
        await expectConverged([a, b]);
        expect(await namesIn(b)).toEqual(["Level", "Lamp", "Door"]);
        expect(errorsOf(a)).toEqual([]);
    });

    test("undoing a delete restores the links to and from the deleted entity in both editors", async () => {
        const {a, b} = await twoClients();
        const [door, lamp] = [await entityNamed(a, "Door"), await entityNamed(a, "Lamp")];
        await a.workspace.addComponent([door], SWITCH, {lights: lamp});
        await a.workspace.addComponent([lamp], SWITCH, {lights: door});
        await a.workspace.addResource(WEATHER);
        await a.workspace.setResourceField(WEATHER, FOCUS, lamp);
        await a.workspace.destroy([lamp]);
        await expectConverged([a, b]);
        await a.workspace.undoLast();
        await expectConverged([a, b]);
        for (const client of [a, b]) {
            const [restoredDoor, restoredLamp] = [await entityNamed(client, "Door"), await entityNamed(client, "Lamp")];
            expect(fieldsOf(await ask(client.harnessed, {op: "getEntity", entity: restoredDoor}), SWITCH)).toEqual({lights: restoredLamp});
            expect(fieldsOf(await ask(client.harnessed, {op: "getEntity", entity: restoredLamp}), SWITCH)).toEqual({lights: restoredDoor});
            expect((await ask(client.harnessed, {op: "getResource", typeName: WEATHER})).fields[FOCUS]).toBe(restoredLamp);
            expect(errorsOf(client)).toEqual([]);
        }
    });

    test("a duplicate, a paste and a new prefab keep their links in both editors, also after undo and redo", async () => {
        const {a, b} = await twoClients();
        const listedFirst = await summaries(a);
        const [door, lamp] = [await entityNamed(a, "Door"), await entityNamed(a, "Lamp")];
        await a.workspace.addComponent([door], SWITCH, {lights: lamp});
        await a.workspace.addComponent([lamp], SWITCH, {lights: door});
        const targetsIn = async (client: Client): Promise<unknown[]> => {
            const listed = await summaries(client);
            const recordIds = new Map<unknown, unknown>(listed.map(summary => [summary.entity, summary.recordId]));
            const switches = listed.filter(summary => summary.componentTypeNames.includes(SWITCH));
            const details = await Promise.all(switches.map(({entity}) => ask(client.harnessed, {op: "getEntity", entity})));
            return details.map(detail => recordIds.get(fieldsOf(detail, SWITCH)?.lights)).sort();
        };
        const [doorId, lampId] = ["Door", "Lamp"].map(name => byName(listedFirst, name)?.recordId);
        await a.workspace.duplicate([door]);
        await a.workspace.copy([lamp]);
        await a.workspace.paste();
        await a.workspace.createPrefab(door, "prefabs");
        const made = a.workspace.undo.depth;
        for (const depth of [made, made - PAIR, 0, made]) {
            await a.workspace.jumpToHistory(depth);
            await expectConverged([a, b]);
            if (depth === made) expect(await targetsIn(b)).toEqual([doorId, doorId, lampId, lampId]);
        }
        for (const client of [a, b]) expect(errorsOf(client)).toEqual([]);
    });

    test("scene resource edits reach the other editor, and undoing one somebody changed since is skipped", async () => {
        const {a, b} = await twoClients();
        expect(await a.workspace.addResource(WEATHER)).toBe(true);
        await quiet([a, b]);
        expect(await windOf(b)).toBe(0);
        await a.workspace.setResourceField(WEATHER, WIND, 7);
        await expectConverged([a, b]);
        expect(await windOf(b)).toBe(7);
        await b.workspace.setResourceField(WEATHER, WIND, 3);
        await quiet([a, b]);
        await a.workspace.undoLast();
        await expectConverged([a, b]);
        expect(await windOf(a)).toBe(3);
        expect(noticed(a, "Skipped undoing")).toBe(true);
        await b.workspace.removeResource(WEATHER);
        await expectConverged([a, b]);
        expect(await windOf(a)).toBeUndefined();
    });

    test("prefab apply updates every instance with the same record ids in both editors, and a revert is shared", async () => {
        const {a, b} = await twoClients();
        await a.workspace.instantiateAsset(CRATE_PATH, {target: {parent: null, before: null}});
        await a.workspace.instantiateAsset(CRATE_PATH, {target: {parent: null, before: null}});
        await expectConverged([a, b]);
        const crates = (await summaries(a)).filter(summary => summary.name === "Crate");
        expect(crates.length).toBe(2);
        await a.workspace.createEmpty(crates[0].entity);
        await quiet([a, b]);
        await a.workspace.applyPrefab(crates[0].entity);
        await expectConverged([a, b]);
        const added = (listed: readonly EditorEntitySummary[]) => listed.filter(summary => summary.name === DEFAULT_ENTITY_NAME).map(summary => summary.recordId);
        expect(added(await summaries(a)).length).toBe(2);
        expect(added(await summaries(b))).toEqual(added(await summaries(a)));
        const lids = (await summaries(b)).filter(summary => summary.name === "Lid");
        await b.workspace.destroy([lids[1].entity]);
        await quiet([a, b]);
        expect((await summaries(a)).filter(summary => summary.name === "Lid").length).toBe(1);
        await b.workspace.revertPrefab((await summaries(b)).filter(summary => summary.name === "Crate")[1].entity);
        await expectConverged([a, b]);
        const restored = (listed: readonly EditorEntitySummary[]) => listed.filter(summary => summary.name === "Lid").map(summary => summary.recordId);
        expect(restored(await summaries(a)).length).toBe(2);
        expect(restored(await summaries(a))).toEqual(restored(await summaries(b)));
        expect([...errorsOf(a), ...errorsOf(b)]).toEqual([]);
    });

    test("a prefab's reordered, inserted and removed children reach both editors, which keep an override and a link on a child, and undo gives a removed one back", async () => {
        const {server, a, b} = await twoClients();
        await a.workspace.instantiateAsset(CRATE_PATH, {target: {parent: null, before: null}});
        await expectConverged([a, b]);
        await b.workspace.addComponent([await entityNamed(b, "Lamp")], SWITCH, {lights: await entityNamed(b, "Lid")});
        await moveTo(b, "Lid", [0, 5, 0]);
        await expectConverged([a, b]);
        const expectLidKept = async () => {
            await expectConverged([a, b]);
            for (const client of [a, b]) {
                const lid = await entityNamed(client, "Lid");
                const {overrides} = await ask(client.harnessed, {op: "getPrefabOverrides", entity: await entityNamed(client, "Crate")});
                expect([await positionOf(client, "Lid"), fieldsOf(await ask(client.harnessed, {op: "getEntity", entity: await entityNamed(client, "Lamp")}), SWITCH)?.lights, overrides]).toEqual([[0, 5, 0], lid, ["2/LocalPosition.xyz"]]);
            }
        };
        await expectLidKept();

        const [crate, lid] = parseSceneDocument(CRATE_TEXT).entities;
        const strap: SceneEntityRecord = {id: 3, name: "Strap", enabled: true, components: {LocalPosition: {xyz: [0, 2, 0]}, Parent: {entity: 1}}};
        const useCrate = async (entities: readonly SceneEntityRecord[]) => {
            server.files.set(CRATE_PATH, new TextEncoder().encode(JSON.stringify({...parseSceneDocument(CRATE_TEXT), entities})));
            await a.workspace.updateInstancesOf([CRATE_PATH]);
            await quiet([a, b]);
        };
        await useCrate([strap, crate, lid]);
        await expectLidKept();
        const order = async (client: Client) => childrenOf(client.harnessed.world, await entityNamed(client, "Crate")).map(child => client.harnessed.world.entityManager.nameOf(child));
        expect([await order(a), await order(b)]).toEqual([["Strap", "Lid"], ["Strap", "Lid"]]);
        await useCrate([crate, {...lid, siblingIndex: 0}, {...strap, siblingIndex: 1}]);
        await expectLidKept();
        expect([await order(a), await order(b)]).toEqual([["Lid", "Strap"], ["Lid", "Strap"]]);

        await useCrate([crate, strap]);
        await expectConverged([a, b]);
        expect([await order(a), await order(b)]).toEqual([["Strap"], ["Strap"]]);
        await a.workspace.undoLast();
        await quiet([a, b]);
        await expectLidKept();
        expect([...errorsOf(a), ...errorsOf(b)]).toEqual([]);
    });

    test("a prefab update that changes the shared scene marks it for every editor until one saves it, and never asks a guest to save", async () => {
        const {server, room, a, b} = await twoClients();
        const gus = await join(server, room, "Gus", {role: CollabRole.Guest});
        const everyone = [a, b, gus];
        await a.workspace.instantiateAsset(CRATE_PATH, {target: {parent: null, before: null}});
        await expectConverged(everyone);
        expect(await a.workspace.scenes.save()).toBe(true);
        await quiet(everyone);
        const marks = () => everyone.map(({workspace}) => workspace.scenes.dirty);
        expect(marks()).toEqual([false, false, false]);

        const [crate, lid] = parseSceneDocument(CRATE_TEXT).entities;
        const openCrate = {...parseSceneDocument(CRATE_TEXT), entities: [crate, {...lid, components: {...lid.components, LocalPosition: {xyz: [0, 3, 0]}}}]};
        server.files.set(CRATE_PATH, new TextEncoder().encode(JSON.stringify(openCrate)));
        await a.workspace.updateInstancesOf([CRATE_PATH]);
        await expectConverged(everyone);
        expect([await positionOf(gus, "Lid"), marks()]).toEqual([[0, 3, 0], [true, true, false]]);
        expect(await a.workspace.scenes.save()).toBe(true);
        await quiet(everyone);
        expect(marks()).toEqual([false, false, false]);
    });

    test("a move into another scene through the Parent field converges with the same record ids, and so does moving back", async () => {
        const {a, b} = await twoClients();
        await openOtherScene([a, b]);
        await a.workspace.reparent([await entityNamed(a, "Lamp")], {parent: await entityNamed(a, "Rock"), before: null});
        await expectConverged([a, b]);
        expect(await scenePathOf(b, "Lamp")).toBe(OTHER_PATH);
        const moved = await summaryNamed(b, "Lamp");
        expect([moved.parent, moved.recordId]).toEqual([await entityNamed(b, "Rock"), (await summaryNamed(a, "Lamp")).recordId]);
        await b.workspace.rename(await entityNamed(b, "Lamp"), "Torch");
        await quiet([a, b]);
        await a.workspace.reparent([await entityNamed(a, "Torch")], {parent: await entityNamed(a, "Level"), before: null});
        await expectConverged([a, b]);
        expect(await scenePathOf(b, "Torch")).toBe(LEVEL_PATH);
        await a.workspace.undoLast();
        await expectConverged([a, b]);
        expect(await scenePathOf(b, "Torch")).toBe(OTHER_PATH);
        expect([...errorsOf(a), ...errorsOf(b)]).toEqual([]);
    });

    test("after a dropped connection an editor rejoins, catches up and sends the edits it made meanwhile", async () => {
        const {a, b} = await twoClients();
        await dropUntilReconnected(a, async () => {
            await a.workspace.rename(await entityNamed(a, "Door"), "Gate");
            await moveTo(a, "Lamp", [6, 0, 0]);
            await b.workspace.rename(await entityNamed(b, "Level"), "World");
            await quiet([b]);
        });
        await expectConverged([a, b]);
        expect(await namesIn(b)).toEqual(["World", "Gate", "Lamp"]);
        expect(await positionOf(b, "Lamp")).toEqual([6, 0, 0]);
        expect(noticed(a, REJOINED_SESSION)).toBe(true);
        await b.workspace.rename(await entityNamed(b, "Lamp"), "Torch");
        await expectConverged([a, b]);
        expect(await namesIn(a)).toEqual(["World", "Gate", "Torch"]);
    });

    test("editors whose server was started again meet in its new room at once when it tells who is there, and nothing unsaved is lost or doubled", async () => {
        const server = sharedProject(), formerRoom = new CollabRoom(), presence = new EditorCountAnnouncer();
        presence.announce(PAIR);
        const a = await join(server, formerRoom, "Ana", {presence}), b = await join(server, formerRoom, "Ben", {presence});
        await a.workspace.createEmpty(null);
        await expectConverged([a, b]);
        for (const client of [a, b]) {
            client.link.unreachable = true;
            client.link.drop();
        }
        expect(await waitFor(() => a.session.rejoining && b.session.rejoining)).toBe(true);
        await a.workspace.rename(await entityNamed(a, "Door"), "Gate");
        await b.workspace.rename(await entityNamed(b, "Lamp"), "Torch");
        await sleep(SEVERAL_REJOIN_ATTEMPTS_MS);
        const room = new CollabRoom();
        for (const client of [a, b]) {
            client.link.room = room;
            client.link.unreachable = false;
        }
        const announcedAt = performance.now();
        presence.announce(PAIR);
        expect(await waitFor(() => a.session.joined && b.session.joined)).toBe(true);
        expect(performance.now() - announcedAt < FIRST_REJOIN_DELAY_MS).toBe(true);
        await expectConverged([a, b]);
        expect((await namesIn(b)).sort()).toEqual(["Entity", "Gate", "Level", "Torch"]);
        expect(await a.workspace.scenes.save()).toBe(true);
        expect(["Gate", "Torch", "Entity"].every(name => server.text(LEVEL_PATH)?.includes(name))).toBe(true);
    });

    test("an editor whose game was started again gets everybody's unsaved edits back from the room, its own too, and loses none", async () => {
        const {server, a, b} = await twoClients();
        await a.workspace.rename(await entityNamed(a, "Door"), "Gate");
        await b.workspace.rename(await entityNamed(b, "Lamp"), "Torch");
        await expectConverged([a, b]);
        const restarted = await startedAgain(a);
        await expectConverged([restarted, b]);
        expect(await namesIn(restarted)).toEqual(["Level", "Gate", "Torch"]);
        expect(a.workspace.consoleLog.entries.filter(entry => entry.level !== "info").map(entry => entry.text)).toEqual([]);
        await b.workspace.rename(await entityNamed(b, "Level"), "World");
        await expectConverged([restarted, b]);
        expect(await a.workspace.scenes.save()).toBe(true);
        expect(["World", "Gate", "Torch"].every(name => server.text(LEVEL_PATH)?.includes(name))).toBe(true);
    });

    test("an editor whose game was started again catches up from its kept scene: nothing is lost or doubled, and it can still undo", async () => {
        const {a, b} = await twoClients();
        await a.workspace.rename(await entityNamed(a, "Door"), "Gate");
        await a.workspace.createEmpty(null);
        await expectConverged([a, b]);
        await a.workspace.keepShownScene();
        const restarting = a.workspace.rename(await entityNamed(a, "Gate"), "Portal").then(() => a.workspace.createEmpty(null));
        await b.workspace.rename(await entityNamed(b, "Lamp"), "Torch");
        await restarting;
        const restarted = await startedAgain(a);
        await expectConverged([restarted, b]);
        expect((await namesIn(restarted)).sort()).toEqual(["Entity", "Entity", "Level", "Portal", "Torch"]);
        expect(a.workspace.undo.history).toEqual({doneOldestFirst: ["Rename", "Create Empty", "Rename", "Create Empty"], undoneNextFirst: []});
        for (let step = 0; step < 3; step++) await a.workspace.undoLast();
        await expectConverged([restarted, b]);
        expect(await namesIn(b)).toEqual(["Level", "Gate", "Torch"]);
        await a.workspace.redoLast();
        await expectConverged([restarted, b]);
        expect((await namesIn(b)).length).toBe(4);
    });

    test("an editor whose game was started again while disconnected keeps its edits, and shares them once it rejoined", async () => {
        const {a, b} = await twoClients();
        let restarted = a;
        await dropUntilReconnected(a, async () => {
            await a.workspace.rename(await entityNamed(a, "Door"), "Gate");
            await a.workspace.keepShownScene();
            await a.workspace.rename(await entityNamed(a, "Lamp"), "Torch");
            restarted = await startedAgain(a);
            expect(await namesIn(restarted)).toEqual(["Level", "Gate", "Torch"]);
            await b.workspace.rename(await entityNamed(b, "Level"), "World");
            await quiet([b]);
        });
        await expectConverged([restarted, b]);
        expect(await namesIn(b)).toEqual(["World", "Gate", "Torch"]);
    });

    test("edits kept while disconnected and shared since are not applied a second time when the game is started again", async () => {
        const {a, b} = await twoClients();
        await a.workspace.createEmpty(null);
        await dropUntilReconnected(a, async () => {
            await a.workspace.createEmpty(null);
            await a.workspace.destroy([await entityNamed(a, "Door")]);
            await a.workspace.keepShownScene();
        });
        await b.workspace.rename(await entityNamed(b, "Lamp"), "Torch");
        await expectConverged([a, b]);
        const restarted = await startedAgain(a);
        await expectConverged([restarted, b]);
        expect(await namesIn(restarted)).toEqual(["Level", "Torch", "Entity", "Entity"]);
        expect(noticed(a, "Dropped")).toBe(false);
    });

    test("an editor whose game was started again after a collaborator saved the scene opens the saved one with the edits made since", async () => {
        const {a, b} = await twoClients();
        await a.workspace.rename(await entityNamed(a, "Door"), "Gate");
        await expectConverged([a, b]);
        await a.workspace.keepShownScene();
        await b.workspace.rename(await entityNamed(b, "Lamp"), "Torch");
        expect(await b.workspace.scenes.save()).toBe(true);
        await b.workspace.rename(await entityNamed(b, "Level"), "World");
        await expectConverged([a, b]);
        const restarted = await startedAgain(a);
        await expectConverged([restarted, b]);
        expect(await namesIn(restarted)).toEqual(["World", "Gate", "Torch"]);
    });

    test("an editor whose owner stops sharing keeps its unsaved edits and can go on editing, but not save into the project, and does not come back by itself", async () => {
        const ownersServer = sharedProject(), sharedServer = sharedProject(), room = new CollabRoom();
        const owner = await join(ownersServer, room, "Olga"), visitor = await join(sharedServer, room, "Vic", {visitorIdOrNone: "visitor-1"});
        await visitor.workspace.rename(await entityNamed(visitor, "Door"), "Gate");
        await expectConverged([owner, visitor]);
        expect(room.visitors.map(member => [member.name, room.unsavedFilesOf(member)])).toEqual([["Vic", [LEVEL_PATH]]]);
        const onDisk = sharedServer.files.get(LEVEL_PATH);
        room.refuseVisitors(SHARING_ENDED);
        sharedServer.reachable = false;
        await sleep(SEVERAL_REJOIN_ATTEMPTS_MS);
        expect([owner.session.members.map(({name}) => name), await namesIn(owner)]).toEqual([["Olga"], ["Level", "Gate", "Lamp"]]);
        expect([noticed(visitor, SHARING_ENDED), noticed(visitor, LOST_SESSION)]).toEqual([true, false]);
        await visitor.workspace.createEmpty(null);
        expect(await namesIn(visitor)).toEqual(["Level", "Gate", "Lamp", DEFAULT_ENTITY_NAME]);
        expect(await visitor.workspace.scenes.save()).toBe(false);
        expect([noticed(visitor, SAVE_WITH_NEW_CODE), noticed(visitor, NO_ANSWER)]).toEqual([true, true]);
        expect([visitor.workspace.scenes.activeTab.dirty, sharedServer.files.get(LEVEL_PATH)]).toEqual([true, onDisk]);
        expect(await namesIn(owner)).toEqual(["Level", "Gate", "Lamp"]);
    });

    test("edits made while disconnected stay local with a notice when a collaborator saved the scene meanwhile", async () => {
        const {a, b} = await twoClients();
        await dropUntilReconnected(a, async () => {
            await a.workspace.rename(await entityNamed(a, "Door"), "Gate");
            await b.workspace.rename(await entityNamed(b, "Lamp"), "Torch");
            expect(await b.workspace.scenes.save()).toBe(true);
        });
        await quiet([a, b]);
        expect(noticed(a, "made while disconnected stayed in this editor")).toBe(true);
        expect(await namesIn(b)).toEqual(["Level", "Door", "Torch"]);
        expect(a.workspace.scenes.activeTab.dirty).toBe(true);
    });

    test("an editor without edits of its own since, and a guest in any case, show the scene as somebody saved it while they were disconnected", async () => {
        const {server, room, a, b} = await twoClients(), guest = await join(server, room, "Gus", {role: CollabRole.Guest});
        await b.workspace.rename(await entityNamed(b, "Door"), "Gate");
        await a.workspace.rename(await entityNamed(a, "Level"), "World");
        await expectConverged([a, b, guest]);
        await dropUntilReconnected(a, () => dropUntilReconnected(guest, async () => {
            await b.workspace.rename(await entityNamed(b, "Lamp"), "Torch");
            expect(await b.workspace.scenes.save()).toBe(true);
            await b.workspace.createEmpty(null);
            await quiet([b]);
        }));
        await quiet([a, b, guest]);
        for (const client of [a, guest]) {
            expect([client.name, await namesIn(client), noticed(client, `Reloaded ${LEVEL_PATH}`)]).toEqual([client.name, ["World", "Gate", "Torch", DEFAULT_ENTITY_NAME], true]);
        }
        expect(noticed(guest, "saving asks")).toBe(false);
    });

    test("an edit that was under way when the connection dropped, or made alone in a tab not shown since, stays although somebody saved the scene meanwhile", async () => {
        const {a, b} = await twoClients();
        await dropUntilReconnected(a, async () => {
            await b.workspace.rename(await entityNamed(b, "Lamp"), "Torch");
            expect(await b.workspace.scenes.save()).toBe(true);
        });
        await quiet([a, b]);
        expect(await namesIn(a)).toEqual(["Level", "Door", "Torch"]);
        a.link.holdWhatTheClientSends();
        await a.workspace.rename(await entityNamed(a, "Door"), "Gate");
        await dropUntilReconnected(a, async () => {
            await b.workspace.rename(await entityNamed(b, "Torch"), "Lantern");
            expect(await b.workspace.scenes.save()).toBe(true);
        });
        await quiet([a, b]);
        expect([await namesIn(a), a.workspace.scenes.activeTab.dirty]).toEqual([["Level", "Gate", "Torch"], true]);

        const server = sharedProject(), room = new CollabRoom(), announcer = new EditorCountAnnouncer();
        announcer.announce(SOLO);
        const c = await join(server, room, "Cleo", {presence: announcer});
        await c.workspace.rename(await entityNamed(c, "Door"), "Gate");
        await c.workspace.scenes.openScene(OTHER_PATH);
        announcer.announce(PAIR);
        const d = await join(server, room, "Dora");
        expect(await waitFor(() => c.session.joined)).toBe(true);
        await dropUntilReconnected(c, async () => {
            await d.workspace.rename(await entityNamed(d, "Lamp"), "Torch");
            expect(await d.workspace.scenes.save()).toBe(true);
        });
        await quiet([c, d]);
        await c.workspace.scenes.openScene(LEVEL_PATH);
        await quiet([c, d]);
        expect(await namesIn(c)).toEqual(["Level", "Gate", "Lamp"]);
    });

    test("a display name set in Preferences is stored and shown to the other editors", async () => {
        const {a, b} = await twoClients();
        a.workspace.setDisplayName("  Annie  ");
        expect(await waitFor(() => b.session.members.some(member => member.name === "Annie"))).toBe(true);
        expect(a.storage.read(DISPLAY_NAME_STORAGE_KEY)).toBe("Annie");
        a.workspace.setDisplayName("");
        expect(await waitFor(() => b.session.members.some(member => member.name === "Ana"))).toBe(true);
    });

    test("an editor alone does not join the room or make extra world requests, and shares its unsaved edits once a second editor opens the project", async () => {
        const server = sharedProject();
        const room = new CollabRoom();
        const announcer = new EditorCountAnnouncer();
        announcer.announce(SOLO);
        const a = await join(server, room, "Ana", {presence: announcer});
        expect([a.session.joined, room.memberCount]).toEqual([false, 0]);
        const door = await entityNamed(a, "Door");
        a.requestedOps.length = 0;
        await a.workspace.rename(door, "Gate");
        expect(a.requestedOps.slice(0, a.requestedOps.indexOf("renameEntity") + 1)).toEqual(["getEntity", "renameEntity"]);
        await moveTo(a, "Lamp", [8, 0, 0]);
        await a.workspace.createEmpty(await entityNamed(a, "Level"));
        await a.workspace.destroy([await entityNamed(a, "Gate")]);
        announcer.announce(PAIR);
        const b = await join(server, room, "Ben");
        await expectConverged([a, b]);
        expect(a.session.joined).toBe(true);
        expect(await namesIn(b)).toEqual(["Level", "Lamp", DEFAULT_ENTITY_NAME]);
        expect(await positionOf(b, "Lamp")).toEqual([8, 0, 0]);
        expect((await summaryNamed(b, DEFAULT_ENTITY_NAME)).recordId).toBe((await summaryNamed(a, DEFAULT_ENTITY_NAME)).recordId);
        await b.workspace.rename(await entityNamed(b, "Lamp"), "Torch");
        await expectConverged([a, b]);
        expect(await namesIn(a)).toEqual(["Level", "Torch", DEFAULT_ENTITY_NAME]);
    });
});

describe("sharing over connections that fail", () => {
    test("an editor the room loses to its timeout rejoins by itself, and its edits before, during and after are neither lost nor applied twice", async () => {
        const server = sharedProject(), room = new CollabRoom({linkSettings: QUICK_TIMEOUT});
        const a = await join(server, room, "Ana", {linkSettings: QUICK_TIMEOUT}), b = await join(server, room, "Ben", {linkSettings: QUICK_TIMEOUT});
        await a.workspace.createEmpty(null);
        await quiet([a, b]);
        const logged = room.loggedOperationCount(LEVEL_PATH);
        a.link.goSilent();
        await a.workspace.createEmpty(null);
        await a.workspace.rename(await entityNamed(a, "Door"), "Gate");
        expect([a.session.joined, room.loggedOperationCount(LEVEL_PATH)]).toEqual([true, logged]);
        expect(await waitFor(() => a.session.rejoining)).toBe(true);
        await moveTo(a, "Lamp", [6, 0, 0]);
        await moveTo(b, "Level", [0, 5, 0]);
        expect(await waitFor(() => a.session.joined, REJOIN_TIMEOUT_MS)).toBe(true);
        await expectConverged([a, b]);
        expect([await namesIn(b), await positionOf(b, "Lamp"), await positionOf(a, "Level")]).toEqual([["Level", "Gate", "Lamp", DEFAULT_ENTITY_NAME, DEFAULT_ENTITY_NAME], [6, 0, 0], [0, 5, 0]]);
        expect([room.loggedOperationCount(LEVEL_PATH) - logged, room.memberCount]).toEqual([4, 2]);
    });

    test("an edit on its way when the connection drops counts once, whether it never arrived, arrived unanswered or arrives late", async () => {
        const {room, a, b} = await twoClients();
        a.link.holdWhatTheClientSends();
        await a.workspace.rename(await entityNamed(a, "Door"), "Gate");
        const deliverLate = a.link.dropWithEditsUnderWay();
        expect(await waitFor(() => a.session.rejoining)).toBe(true);
        expect(await waitFor(() => a.session.joined, REJOIN_TIMEOUT_MS)).toBe(true);
        await quiet([a, b]);
        deliverLate();
        await expectConverged([a, b]);
        expect([room.loggedOperationCount(LEVEL_PATH), room.memberCount, await namesIn(b)]).toEqual([1, 2, ["Level", "Gate", "Lamp"]]);
        a.link.holdWhatTheRoomSends();
        await a.workspace.rename(await entityNamed(a, "Lamp"), "Torch");
        expect(await waitFor(() => room.loggedOperationCount(LEVEL_PATH) === 2)).toBe(true);
        a.link.drop();
        expect(await waitFor(() => a.session.rejoining)).toBe(true);
        a.link.releaseWhatTheRoomSent();
        expect(await waitFor(() => a.session.joined, REJOIN_TIMEOUT_MS)).toBe(true);
        await expectConverged([a, b]);
        expect([room.loggedOperationCount(LEVEL_PATH), await namesIn(b)]).toEqual([2, ["Level", "Gate", "Torch"]]);
    });

    test("an editor that joins during a long replay sees no edit from after it before the replay is complete, and keeps its own", async () => {
        const server = sharedProject(), room = new CollabRoom({replayPartBytes: ONE_EDIT_PER_PART});
        const a = await join(server, room, "Ana"), b = await join(server, room, "Ben");
        const seen: string[] = [];
        const look = async (): Promise<void> => {
            const shown = JSON.stringify([await positionOf(b, "Lamp"), (await namesIn(b)).includes("Cave")]);
            if (seen[seen.length - 1] !== shown) seen.push(shown);
        };
        await look();
        b.link.unreachable = true;
        b.link.drop();
        expect(await waitFor(() => b.session.rejoining)).toBe(true);
        for (let step = 1; step <= MOVES; step++) await moveTo(a, "Lamp", [step, 0, 0]);
        b.link.holdWhatTheRoomSends();
        b.link.unreachable = false;
        let passed = 0;
        const deadline = performance.now() + REJOIN_TIMEOUT_MS;
        while (!(b.session.joined && b.session.idle) && performance.now() < deadline) {
            b.link.passOneOfWhatTheRoomSent();
            await sleep(QUIET_POLL_MS);
            await flushed(b);
            await look();
            if (!b.session.joined || ++passed !== MOVES) continue;
            await a.workspace.rename(await entityNamed(a, "Level"), "Cave");
            await moveTo(a, "Lamp", [9, 9, 9]);
            await b.workspace.rename(await entityNamed(b, "Door"), "Gate");
        }
        b.link.releaseWhatTheRoomSent();
        await expectConverged([a, b]);
        expect(passed > MOVES).toBe(true);
        expect(seen).toEqual(["[[4,2,0],false]", "[[9,9,9],true]"]);
        expect([await namesIn(a), room.loggedOperationCount(LEVEL_PATH)]).toEqual([["Cave", "Gate", "Lamp"], MOVES + 3]);
    });

    test("unsaved edits of an editor who was alone when its connection dropped reach whoever joins later, however long it was away", async () => {
        for (const [awayMs, sharedEdits] of [[0, 3], [LOST_MEMBERS_REJOIN_TIME_MS, 4]]) {
            let nowMs = START_MS;
            const server = sharedProject(), room = new CollabRoom({nowMs: () => nowMs});
            const a = await join(server, room, "Ana");
            await a.workspace.rename(await entityNamed(a, "Door"), "Gate");
            await a.workspace.createEmpty(null);
            await quiet([a]);
            await dropUntilReconnected(a, async () => {
                await moveTo(a, "Lamp", [6, 0, 0]);
                nowMs += awayMs;
            });
            await quiet([a]);
            const b = await join(server, room, "Ben");
            await expectConverged([a, b]);
            expect([awayMs, await namesIn(b), await positionOf(b, "Lamp"), room.loggedOperationCount(LEVEL_PATH)]).toEqual([awayMs, ["Level", "Gate", "Lamp", DEFAULT_ENTITY_NAME], [6, 0, 0], sharedEdits]);
            await b.workspace.createEmpty(null);
            await quiet([a, b]);
            await a.workspace.createEmpty(null);
            await expectConverged([a, b]);
            const recordIds = (await summaries(a)).map(summary => summary.recordId);
            expect([recordIds.length, new Set(recordIds).size]).toEqual([6, 6]);
        }
    });

    test("editors whose project server started again share their unsaved edits anew, once each, also with whoever joins later", async () => {
        const {server, a, b} = await twoClients();
        await a.workspace.createEmpty(null);
        await b.workspace.rename(await entityNamed(b, "Door"), "Gate");
        await quiet([a, b]);
        const restarted = new CollabRoom();
        for (const client of [b, a]) await dropUntilReconnected(client, async () => {
            client.link.room = restarted;
        });
        await expectConverged([a, b]);
        const c = await join(server, restarted, "Cleo");
        await expectConverged([a, b, c]);
        expect(await namesIn(c)).toEqual(["Level", "Gate", "Lamp", DEFAULT_ENTITY_NAME]);
        await b.workspace.rename(await entityNamed(b, "Lamp"), "Torch");
        await expectConverged([a, b, c]);
        expect(await namesIn(a)).toEqual(["Level", "Gate", "Torch", DEFAULT_ENTITY_NAME]);
    });

    describe("an editor that returns late to a server that was started again", () => {
        async function awayAfterSharedEdits(): Promise<{readonly server: FakeProjectServer, readonly restarted: CollabRoom, readonly a: Client, readonly b: Client, readonly returns: (client: Client) => Promise<void>}> {
            const {server, a, b} = await twoClients();
            await b.workspace.rename(await entityNamed(b, "Door"), "Gate");
            await moveTo(a, "Lamp", [1, 1, 1]);
            await a.workspace.createEmpty(null);
            await expectConverged([a, b]);
            const restarted = new CollabRoom();
            for (const client of [a, b]) {
                client.link.unreachable = true;
                client.link.drop();
                client.link.room = restarted;
            }
            expect(await waitFor(() => a.session.rejoining && b.session.rejoining)).toBe(true);
            const returns = async (client: Client): Promise<void> => {
                client.link.unreachable = false;
                expect(await waitFor(() => client.session.joined, REJOIN_TIMEOUT_MS)).toBe(true);
                await quiet([client]);
            };
            return {server, restarted, a, b, returns};
        }

        test("takes over what the others did since, instead of bringing its older copy of the same edits back", async () => {
            const {a, b, returns} = await awayAfterSharedEdits();
            await returns(a);
            await a.workspace.rename(await entityNamed(a, "Gate"), "Portal");
            await moveTo(a, "Lamp", [2, 2, 2]);
            await a.workspace.destroy([await entityNamed(a, DEFAULT_ENTITY_NAME)]);
            await returns(b);
            await expectConverged([a, b]);
            expect([await namesIn(b), await positionOf(b, "Lamp")]).toEqual([["Level", "Portal", "Lamp"], [2, 2, 2]]);
        });

        test("keeps and shares what it did meanwhile, on entities the others restored too, and can still undo its steps from before", async () => {
            const {a, b, returns} = await awayAfterSharedEdits();
            await b.workspace.rename(await entityNamed(b, DEFAULT_ENTITY_NAME), "Bush");
            await moveTo(b, "Lamp", [3, 3, 3]);
            await a.workspace.rename(await entityNamed(a, "Level"), "World");
            await returns(a);
            await returns(b);
            await expectConverged([a, b]);
            expect([await namesIn(a), await positionOf(a, "Lamp")]).toEqual([["World", "Gate", "Lamp", "Bush"], [3, 3, 3]]);
            for (let step = 0; step < 3; step++) await b.workspace.undoLast();
            await expectConverged([a, b]);
            expect([await namesIn(a), await positionOf(a, "Lamp")]).toEqual([["World", "Door", "Lamp", DEFAULT_ENTITY_NAME], [1, 1, 1]]);
            await a.workspace.undoLast();
            await expectConverged([a, b]);
            expect(await namesIn(b)).toEqual(["Level", "Door", "Lamp", DEFAULT_ENTITY_NAME]);
        });

        test("shares every edit when only someone who never saw them is there", async () => {
            const {server, restarted, a, b, returns} = await awayAfterSharedEdits();
            const c = await join(server, restarted, "Cleo");
            await c.workspace.rename(await entityNamed(c, "Level"), "World");
            await quiet([c]);
            await returns(b);
            await returns(a);
            await expectConverged([a, b, c]);
            expect([await namesIn(c), await positionOf(c, "Lamp")]).toEqual([["World", "Gate", "Lamp", DEFAULT_ENTITY_NAME], [1, 1, 1]]);
        });

        test("keeps its copy of a scene somebody saved meanwhile, says so, and loads the saved one when asked to on saving", async () => {
            const {server, a, b, returns} = await awayAfterSharedEdits();
            await returns(a);
            await a.workspace.rename(await entityNamed(a, "Gate"), "Portal");
            expect(await a.workspace.scenes.save()).toBe(true);
            const saved = server.text(LEVEL_PATH);
            await b.workspace.rename(await entityNamed(b, DEFAULT_ENTITY_NAME), "Bush");
            await returns(b);
            expect([await namesIn(b), noticed(b, "1 edit to scenes/level.scene.json made while disconnected stayed in this editor"), noticed(b, "your unsaved changes are kept")]).toEqual([["Level", "Gate", "Lamp", "Bush"], true, true]);
            b.prompts.choiceAnswer = "reload";
            await b.workspace.scenes.save();
            await b.workspace.rename(await entityNamed(b, "Lamp"), "Torch");
            await quiet([a, b]);
            expect([await namesIn(a), server.text(LEVEL_PATH)]).toEqual([["Level", "Portal", "Torch", DEFAULT_ENTITY_NAME], saved]);
            expect(await a.workspace.scenes.loadedTexts()).toEqual(await b.workspace.scenes.loadedTexts());
        });

        test("keeps edits that whoever saved the scene meanwhile never saw", async () => {
            const {server, restarted, b, returns} = await awayAfterSharedEdits();
            const c = await join(server, restarted, "Cleo");
            await c.workspace.rename(await entityNamed(c, "Level"), "World");
            expect(await c.workspace.scenes.save()).toBe(true);
            await returns(b);
            await quiet([b, c]);
            expect([await namesIn(b), noticed(b, "your unsaved changes are kept")]).toEqual([["Level", "Gate", "Lamp", DEFAULT_ENTITY_NAME], true]);
        });

        test("does the same for a scene in a tab it doesn't show, once it shows that tab", async () => {
            const {a, b, returns} = await awayAfterSharedEdits();
            await b.workspace.scenes.openScene(OTHER_PATH);
            await returns(a);
            await a.workspace.rename(await entityNamed(a, "Gate"), "Portal");
            await returns(b);
            await b.workspace.scenes.openScene(LEVEL_PATH);
            await expectConverged([a, b]);
            expect(await namesIn(b)).toEqual(["Level", "Portal", "Lamp", DEFAULT_ENTITY_NAME]);
            await b.workspace.rename(await entityNamed(b, "Lamp"), "Torch");
            await expectConverged([a, b]);
            expect(await namesIn(a)).toEqual(["Level", "Portal", "Torch", DEFAULT_ENTITY_NAME]);
        });

        test("shares an edit made while it still waits for what the others did", async () => {
            const {a, b, returns} = await awayAfterSharedEdits();
            await returns(a);
            await a.workspace.rename(await entityNamed(a, "Gate"), "Portal");
            b.link.holdWhatTheRoomSends();
            b.link.unreachable = false;
            expect(await waitFor(() => {
                b.link.passOneOfWhatTheRoomSent();
                return b.session.joined;
            }, REJOIN_TIMEOUT_MS)).toBe(true);
            await b.workspace.rename(await entityNamed(b, DEFAULT_ENTITY_NAME), "Bush");
            await moveTo(b, "Lamp", [5, 5, 5]);
            b.link.releaseWhatTheRoomSent();
            await expectConverged([a, b]);
            expect([await namesIn(a), await positionOf(a, "Lamp")]).toEqual([["Level", "Portal", "Lamp", "Bush"], [5, 5, 5]]);
        });

        test("shares an edit that needs an entity the room doesn't know yet after that entity, although it was made first", async () => {
            const {server, restarted, b} = await awayAfterSharedEdits();
            const c = await join(server, restarted, "Cleo");
            b.link.holdWhatTheRoomSends();
            b.link.unreachable = false;
            expect(await waitFor(() => {
                b.link.passOneOfWhatTheRoomSent();
                return b.session.joined;
            }, REJOIN_TIMEOUT_MS)).toBe(true);
            await b.workspace.reparent([await entityNamed(b, "Lamp")], {parent: await entityNamed(b, DEFAULT_ENTITY_NAME), before: null});
            b.link.releaseWhatTheRoomSent();
            await expectConverged([b, c]);
            expect((await summaries(c)).find(summary => summary.name === "Lamp")?.parent).toBe(await entityNamed(c, DEFAULT_ENTITY_NAME));
        });

        test("shares what somebody who never came back did in a scene whose tab wasn't shown", async () => {
            const {server, a, b} = await twoClients(), restarted = new CollabRoom();
            await b.workspace.scenes.openScene(OTHER_PATH);
            await a.workspace.rename(await entityNamed(a, "Lamp"), "Torch");
            await quiet([a, b]);
            a.session.detach();
            await dropUntilReconnected(b, async () => {
                b.link.room = restarted;
            });
            const c = await join(server, restarted, "Cleo");
            await b.workspace.scenes.openScene(LEVEL_PATH);
            await expectConverged([b, c]);
            expect(await namesIn(c)).toEqual(["Level", "Door", "Torch"]);
        });

        test("edits made alone in a scene whose tab wasn't shown since don't replace newer ones either", async () => {
            const server = sharedProject(), room = new CollabRoom(), restarted = new CollabRoom(), announcer = new EditorCountAnnouncer();
            announcer.announce(SOLO);
            const a = await join(server, room, "Ana", {presence: announcer});
            await a.workspace.rename(await entityNamed(a, "Door"), "Gate");
            await a.workspace.rename(await entityNamed(a, "Lamp"), "Torch");
            await a.workspace.scenes.openScene(OTHER_PATH);
            announcer.announce(PAIR);
            const b = await join(server, room, "Ben");
            expect(await waitFor(() => a.session.joined)).toBe(true);
            for (const client of [b, a]) await dropUntilReconnected(client, async () => {
                client.link.room = restarted;
                if (client === b) await b.workspace.rename(await entityNamed(b, "Door"), "Portal");
            });
            await a.workspace.scenes.openScene(LEVEL_PATH);
            await expectConverged([a, b]);
            expect(await namesIn(b)).toEqual(["Level", "Portal", "Torch"]);
        });

        test("a guest shows the saved scene, also in a tab it doesn't show", async () => {
            for (const shownPath of [LEVEL_PATH, OTHER_PATH]) {
                const server = sharedProject(), room = new CollabRoom(), restarted = new CollabRoom();
                const a = await join(server, room, "Ana"), guest = await join(server, room, "Gus", {role: CollabRole.Guest});
                await a.workspace.rename(await entityNamed(a, "Door"), "Gate");
                await expectConverged([a, guest]);
                if (shownPath !== LEVEL_PATH) await guest.workspace.scenes.openScene(shownPath);
                await dropUntilReconnected(guest, async () => {
                    await dropUntilReconnected(a, async () => {
                        for (const client of [a, guest]) client.link.room = restarted;
                    });
                    await a.workspace.rename(await entityNamed(a, "Gate"), "Portal");
                    expect(await a.workspace.scenes.save()).toBe(true);
                });
                await quiet([a, guest]);
                if (shownPath !== LEVEL_PATH) await guest.workspace.scenes.openScene(LEVEL_PATH);
                await quiet([a, guest]);
                expect([shownPath, await namesIn(guest), noticed(guest, `Reloaded ${LEVEL_PATH}`)]).toEqual([shownPath, ["Level", "Portal", "Lamp"], true]);
            }
        });

        test("a guest shows what the editors have, without edits only an editor who never came back had", async () => {
            const server = sharedProject(), room = new CollabRoom(), restarted = new CollabRoom();
            const a = await join(server, room, "Ana"), guest = await join(server, room, "Gus", {role: CollabRole.Guest});
            await a.workspace.rename(await entityNamed(a, "Door"), "Gate");
            await a.workspace.createEmpty(null);
            await expectConverged([a, guest]);
            a.session.detach();
            await dropUntilReconnected(guest, async () => {
                guest.link.room = restarted;
            });
            const c = await join(server, restarted, "Cleo");
            await c.workspace.rename(await entityNamed(c, "Lamp"), "Torch");
            await expectConverged([c, guest]);
            expect([await namesIn(guest), guest.session.joined]).toEqual([["Level", "Door", "Torch"], true]);
        });
    });

    test("a guest whose editor was changed to let it edit is still a guest to the room", async () => {
        const server = sharedProject(), room = new CollabRoom();
        const a = await join(server, room, "Ana"), mallory = await join(server, room, "Mallory", {grantedRole: CollabRole.Guest});
        expect([mallory.workspace.readOnly, a.session.members.map(member => member.role)]).toEqual([false, ["editor", "guest"]]);
        await mallory.workspace.rename(await entityNamed(mallory, "Door"), "Hacked");
        expect(await waitFor(() => noticed(mallory, GUEST_EDITS_REFUSED))).toBe(true);
        await quiet([a]);
        expect([await namesIn(a), room.loggedOperationCount(LEVEL_PATH), room.memberCount, mallory.session.joined]).toEqual([["Level", "Door", "Lamp"], 0, 1, false]);
    });
});

async function switchMode(client: Client, mode: EditorMode): Promise<void> {
    await client.workspace.request({op: "setMode", mode});
    expect(await waitFor(() => client.workspace.mode === mode)).toBe(true);
}

async function waitFor(condition: () => boolean, timeoutMs: number = QUIET_TIMEOUT_MS): Promise<boolean> {
    const deadline = performance.now() + timeoutMs;
    while (!condition()) {
        if (performance.now() > deadline) return false;
        await sleep(QUIET_POLL_MS);
    }
    return true;
}

describe("unsaved changes an ended editor left, brought back in a shared session", () => {
    async function keepingOf({workspace}: Client, {saveData}: OpenedSaves): Promise<ChangeKeeping> {
        const documents = {workspace, blueprints: undefined, dataAssets: undefined, code: undefined, settings: undefined};
        return new ChangeKeeping(await KeptChangeRecords.of(saveData, PROJECT_NAME), {documents: () => documents, openSettings: () => undefined});
    }

    async function endedAfterRenaming(client: Client, saves: SharedSaves, name: string, newName: string, keptFor: "nextOpening" | "reload" = "nextOpening"): Promise<void> {
        const opened = await saves.opened(), keeping = await keepingOf(client, opened);
        await client.workspace.rename(await entityNamed(client, name), newName);
        await quiet([client]);
        await client.workspace.markEditedScenes();
        await (keptFor === "reload" ? keeping.keepForReload() : keeping.check());
        await opened.saveData.flush();
        opened.program.ended = true;
        client.session.detach();
    }

    async function broughtBack(client: Client, saves: SharedSaves): Promise<void> {
        client.prompts.choiceAnswer = "all";
        await (await keepingOf(client, await saves.opened())).bringBack();
        await quiet([client]);
    }

    function tabLabels({workspace}: Client): string[] {
        return workspace.scenes.tabs.tabs.map(tab => tab.label);
    }

    test("with others in it, a changed scene comes back in an untitled tab of its own; the shared scene and the other editors stay as they are", async () => {
        const server = sharedProject(), saves = new SharedSaves();
        await endedAfterRenaming(await join(server, new CollabRoom(), "Ana"), saves, "Lamp", "Changed");
        const room = new CollabRoom(), ana = await join(server, room, "Ana"), ben = await join(server, room, "Ben");
        await broughtBack(ana, saves);
        const {scenes} = ana.workspace, [{message}] = ana.prompts.askedChoices;
        expect([message.includes("tabs of their own"), tabLabels(ana), (await namesIn(ana)).includes("Changed")]).toEqual([true, ["level", "Untitled *"], true]);
        await scenes.activate(scenes.tabs.tabs[0]);
        expect((await namesIn(ana)).includes("Changed")).toBe(false);
        await expectConverged([ana, ben]);
    });

    test("with nobody else in it, a changed scene comes back in place, and whoever joins later sees the changes", async () => {
        const server = sharedProject(), saves = new SharedSaves();
        await endedAfterRenaming(await join(server, new CollabRoom(), "Ana"), saves, "Lamp", "Changed");
        const room = new CollabRoom(), ana = await join(server, room, "Ana");
        await broughtBack(ana, saves);
        expect([ana.prompts.askedChoices[0].message.includes("tabs of their own"), tabLabels(ana)]).toEqual([false, ["level *"]]);
        const ben = await join(server, room, "Ben");
        await quiet([ana, ben]);
        expect([await namesIn(ben), await ben.workspace.scenes.loadedTexts()]).toEqual([["Level", "Door", "Changed"], await ana.workspace.scenes.loadedTexts()]);
    });

    test("changes the others still have are not offered, and a reload doesn't apply them twice", async () => {
        const {server, room, a, b} = await twoClients(), saves = new SharedSaves();
        await endedAfterRenaming(a, saves, "Lamp", "Changed");
        const again = await join(server, room, "Ana");
        await broughtBack(again, saves);
        expect([again.prompts.askedChoices, tabLabels(again).length, await namesIn(again)]).toEqual([[], 1, ["Level", "Door", "Changed"]]);
        await endedAfterRenaming(again, saves, "Door", "Gate", "reload");
        const reloaded = await join(server, room, "Ana");
        await broughtBack(reloaded, saves);
        expect([reloaded.prompts.askedChoices, tabLabels(reloaded).length, await namesIn(b)]).toEqual([[], 1, ["Level", "Gate", "Changed"]]);
        await expectConverged([reloaded, b]);
    });

    test("an editor that hasn't heard yet who else is there waits for that and for their changes before it offers its own", async () => {
        const {server, room, a} = await twoClients(), saves = new SharedSaves(), announcer = new EditorCountAnnouncer();
        await endedAfterRenaming(a, saves, "Lamp", "Changed");
        const again = await join(server, room, "Ana", {presence: announcer}), bringing = broughtBack(again, saves);
        await quiet([again]);
        expect([again.session.joined, again.prompts.askedChoices]).toEqual([false, []]);
        announcer.announce(PAIR);
        await bringing;
        expect([again.prompts.askedChoices, tabLabels(again).length, await namesIn(again)]).toEqual([[], 1, ["Level", "Door", "Changed"]]);
    });
});
