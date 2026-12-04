import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "fs";
import {dirname, join, resolve} from "path";
import {createProjectServer, listenForSharedEditors, ProjectShare, shareTlsCredentialsOf, SharedBuilds} from "../../src/editor/desktop";
import type {ProjectServer, ShareListener, ShareTlsCredentials} from "../../src/editor/desktop";
import {certificateFingerprint} from "../../src/editor/desktop/certificateFingerprints";
import {READ_ONLY_GUEST_REASON} from "../../src/editor/model/guestAccess";
import {pinnedServerTls} from "../../src/toolchain/launch/pinnedServerTls";
import type {PinnedTls} from "../../src/toolchain/launch/pinnedServerTls";
import {pinnedWebSocket, remoteProjectServerFetch} from "../../src/toolchain/launch/terminalEditorHost";
import {collaborationOf, globalWebSocketOrNone} from "../../src/editor/model/collabConnector";
import {CollabSession, REJOINED_SESSION} from "../../src/editor/model/collabSession";
import type {CollabWebSocket, CollabWebSocketConstructor} from "../../src/editor/project/collabChannels";
import type {EditorSession} from "../../src/editor/model/editorSession";
import {EditorWorkspace} from "../../src/editor/model/editorWorkspace";
import {memoryWorkspaceServices, RecordingEditorPrompts} from "../../src/editor/model/editorWorkspaceTestHarness";
import {MemoryEditorStorage} from "../../src/editor/model/memoryEditorStorage";
import {reactToChangedFiles} from "../../src/editor/model/projectFileReactions";
import {pairedConnection} from "../../src/editor/model/projectServerPairing";
import {editorKeyValueStorage} from "../../src/editor/model/recentProjects";
import {ProjectServerAccess} from "../../src/editor/project/projectServerAccess";
import type {HttpFetch, HttpRequestInit, HttpResponseLike} from "../../src/editor/project/httpFetch";
import type {StreamingFetch, StreamingResponse} from "../../src/editor/project/serverEvents";
import type {ProjectFileSystem} from "../../src/editor/project/projectFileSystem";
import {disposeEditorWorlds, editorWorld} from "../../src/editor/world/service/editorServiceTestHarness";
import type {Harnessed} from "../../src/editor/world/service/editorServiceTestHarness";
import {PROJECT_MANIFEST_FILE} from "../../src/engine/project/projectManifest";
import {SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../src/engine/scene";
import type {Entity} from "../../src/engine/core";

const ROOT = resolve(__dirname, "..", "..");
const FIXTURE_PARENT = join(ROOT, "dist");
const FIXTURE_PREFIX = "collabSession-";
const FIXTURE_REMOVAL_RETRIES = 5;
const LOOPBACK = "127.0.0.1";
const ANY_FREE_PORT = 0;
const HTTP_NOT_FOUND = 404;
const SCENE_PATH = "scenes/main.scene.json";
const PROJECT_NAME = "Collab fixture";
const POLL_INTERVAL_MS = 20;
const QUIET_ROUNDS = 3;
const TIMEOUT_MS = 20_000;
const POSITION = "LocalPosition";
const XYZ = "xyz";
const SOLO_GRACE_MS = 200;
const TLS_FIXTURES = join(ROOT, "tests", "support", "tls");
const TLS_FILES = {certificatePath: join(TLS_FIXTURES, "shareTest.cert.pem"), privateKeyPath: join(TLS_FIXTURES, "shareTest.key.pem")};
const HTTPS_SCHEME = "https";
const SECURE_WEBSOCKET_SCHEME = "wss";
const SHA256_BYTES = 32;
const WRONG_FINGERPRINT = "00".repeat(SHA256_BYTES);

const SCENE_TEXT = JSON.stringify({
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
    readonly prompts: RecordingEditorPrompts;
    readonly sockets: CollabWebSocket[];
    readonly files: ProjectFileSystem;
    readonly close: () => void;
}

interface Transport {
    readonly origin: string;
    readonly fetch: HttpFetch & StreamingFetch;
    readonly webSocket: CollabWebSocketConstructor | undefined;
}

interface Hosted {
    readonly server: ProjectServer;
    readonly share: ProjectShare;
    readonly listener: ShareListener;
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

function errorText(error: unknown): string {
    return error instanceof Error ? error.stack ?? error.message : String(error);
}

function remoteFetch(origin: string) {
    return async (url: string, init?: HttpRequestInit) => await fetch(new URL(url, origin), init as RequestInit) as unknown as HttpResponseLike & StreamingResponse;
}

function writeFixture(folder: string): void {
    const files: Readonly<Record<string, string>> = {[PROJECT_MANIFEST_FILE]: JSON.stringify({name: PROJECT_NAME, startScene: SCENE_PATH}), [SCENE_PATH]: SCENE_TEXT};
    for (const [path, text] of Object.entries(files)) {
        const target = join(folder, ...path.split("/"));
        mkdirSync(dirname(target), {recursive: true});
        writeFileSync(target, text);
    }
}

function trackedWebSocket(sockets: CollabWebSocket[], nativeOrNone: CollabWebSocketConstructor | undefined): CollabWebSocketConstructor | undefined {
    const native = nativeOrNone;
    if (native === undefined) return undefined;
    function opened(url: string): CollabWebSocket {
        const socket = new native!(url);
        sockets.push(socket);
        return socket;
    }
    return opened as unknown as CollabWebSocketConstructor;
}

function plainTransport(origin: string): Transport {
    return {origin, fetch: remoteFetch(origin), webSocket: globalWebSocketOrNone()};
}

function pinnedTransport(origin: string, tls: PinnedTls): Transport {
    return {origin, fetch: remoteProjectServerFetch(origin, tls), webSocket: pinnedWebSocket(tls)};
}

async function openedClient(transport: Transport, code: string, name: string): Promise<Client | undefined> {
    const origin = transport.origin;
    const access = new ProjectServerAccess(transport.fetch, origin, editorKeyValueStorage(new MemoryEditorStorage()));
    const connection = await pairedConnection(access, code);
    if (connection.kind !== "connected") return undefined;
    const server = connection.client;
    const project = await server.shared();
    const events = server.events(project.id);
    const files = server.files(project.id, project.path, events);
    const harnessed = editorWorld();
    const sockets: CollabWebSocket[] = [];
    const collaboration = collaborationOf({
        projectId: project.id, fetch: access.fetch, serverOriginOrNone: origin, authorizeUrl: url => access.authorizedUrl(url),
        webSocketOrNone: trackedWebSocket(sockets, transport.webSocket), nameOrNone: name, presenceOrNone: events,
    });
    const session: EditorSession = {client: harnessed.client, events: {onEvent: () => () => undefined}, files, project: {name: PROJECT_NAME, startScene: SCENE_PATH}, collaboration, role: server.role};
    const prompts = new RecordingEditorPrompts();
    const workspace = new EditorWorkspace(session, {...memoryWorkspaceServices(), prompts});
    const stopReacting = files.onChange(change => reactToChangedFiles(workspace, change.paths));
    const collabSession = workspace.collaboration;
    if (!(collabSession instanceof CollabSession)) return undefined;
    await workspace.loadSchemas();
    await workspace.scenes.openStartScene();
    return {
        name, harnessed, workspace, session: collabSession, prompts, sockets, files,
        close: () => {
            stopReacting();
            events.close();
            workspace.stop();
        },
    };
}

async function waitUntil(condition: () => boolean): Promise<boolean> {
    const deadline = performance.now() + TIMEOUT_MS;
    while (!condition()) {
        if (performance.now() > deadline) return false;
        await sleep(POLL_INTERVAL_MS);
    }
    return true;
}

async function positionOf(client: Client, name: string): Promise<unknown> {
    const entity = await entityNamed(client, name);
    if (entity === undefined) return undefined;
    const details = await client.harnessed.client.request({op: "getEntity", entity});
    return details.components.find(component => component.typeName === POSITION)?.fields[XYZ];
}

function noticed(client: Client, text: string): boolean {
    return client.workspace.consoleLog.entries.some(entry => entry.text.includes(text));
}

async function verifyUndoRejoinAndNames(ana: Client, ben: Client): Promise<void> {
    const clients = [ana, ben];
    await moveTo(ana, "Torch", [2, 0, 0]);
    expect(await quiet(clients), "Ana's move settles");
    await moveTo(ben, "Torch", [3, 0, 0]);
    expect(await quiet(clients), "Ben's later move of the same entity settles");
    await ana.workspace.undoLast();
    expect(await quiet(clients) && JSON.stringify(await positionOf(ben, "Torch")) === JSON.stringify([3, 0, 0]) && noticed(ana, "Skipped undoing"),
        "Ana's undo of a move Ben changed since is skipped with a notice and Ben's value stays");
    await ben.workspace.undoLast();
    expect(await quiet(clients) && JSON.stringify(await positionOf(ana, "Torch")) === JSON.stringify([2, 0, 0]), "Ben's undo restores Ana's value in both editors");

    ana.sockets[ana.sockets.length - 1]?.close();
    const door = await entityNamed(ana, "Gate") ?? await entityNamed(ana, "Portal");
    if (door !== undefined) await ana.workspace.rename(door, "Hatch");
    expect(await waitUntil(() => ana.session.rejoining || ana.session.joined), "Ana notices her dropped connection");
    expect(await waitUntil(() => ana.session.joined && noticed(ana, REJOINED_SESSION)), "Ana rejoins the room on her own after the drop");
    expect(await quiet(clients), "the rejoin settles");
    const [anaSnapshot, benSnapshot] = await Promise.all([snapshotOf(ana), snapshotOf(ben)]);
    expect(anaSnapshot === benSnapshot && (await namesIn(ben)).includes("Hatch"), "the rename Ana made around the drop reached Ben and both editors match again");

    ana.workspace.setDisplayName("Annie");
    expect(await waitUntil(() => ben.session.members.some(member => member.name === "Annie")), "Ben sees Ana's new display name");
}

async function quiet(clients: readonly Client[]): Promise<boolean> {
    const deadline = performance.now() + TIMEOUT_MS;
    let rounds = 0;
    while (rounds < QUIET_ROUNDS) {
        if (performance.now() > deadline) return false;
        await sleep(POLL_INTERVAL_MS);
        for (const client of clients) await client.workspace.run(async () => undefined);
        rounds = clients.every(client => client.session.idle) ? rounds + 1 : 0;
    }
    return true;
}

async function snapshotOf(client: Client): Promise<string> {
    return (await client.harnessed.client.request({op: "exportSnapshot"})).documentText;
}

async function entityNamed(client: Client, name: string): Promise<Entity | undefined> {
    return (await client.harnessed.client.request({op: "listEntities"})).entities.find(summary => summary.name === name)?.entity;
}

async function namesIn(client: Client): Promise<(string | null)[]> {
    return (await client.harnessed.client.request({op: "listEntities"})).entities.map(summary => summary.name);
}

async function moveTo(client: Client, name: string, xyz: readonly number[]): Promise<void> {
    const entity = await entityNamed(client, name);
    if (entity === undefined) throw new Error(`${client.name} has no ${name}`);
    const details = await client.harnessed.client.request({op: "getEntity", entity});
    const before = details.components.find(component => component.typeName === POSITION)?.fields[XYZ] as number[];
    await client.workspace.setFields([{entity, typeName: POSITION, key: XYZ, before, after: [...xyz], entityShape: false}], "Move");
}

function savedNames(folder: string): unknown[] {
    const scene = JSON.parse(readFileSync(join(folder, ...SCENE_PATH.split("/")), "utf8")) as {readonly entities: readonly {readonly name: unknown}[]};
    return scene.entities.map(entity => entity.name);
}

async function messageOf(work: Promise<unknown>): Promise<string> {
    try {
        await work;
        return "";
    } catch (error) {
        return error instanceof Error ? error.message : String(error);
    }
}

async function hostedShare(folder: string, tlsOrNone: ShareTlsCredentials | undefined): Promise<Hosted> {
    const server: ProjectServer = createProjectServer({bun: {unavailableReason: "collaboration checks build nothing"}, browse: false});
    const opened = await server.openProject(folder);
    const share = new ProjectShare({server, projectId: opened.id, builds: SharedBuilds.Refused, isLocalAddress: () => false});
    const respondToSite = async () => new Response("Not found", {status: HTTP_NOT_FOUND});
    const listener: ShareListener = await listenForSharedEditors({host: LOOPBACK, port: ANY_FREE_PORT, share, respondToSite, tlsOrNone});
    return {server, share, listener};
}

function originOf(hosted: Hosted): string {
    return `${hosted.listener.scheme}://${LOOPBACK}:${hosted.listener.port}`;
}

function chatTexts(client: Client): string[] {
    return client.session.chat.map(message => message.text);
}

async function verifyGuestAndChat(hosted: Hosted, transport: Transport, ana: Client, ben: Client, clients: Client[], folder: string): Promise<void> {
    const gus = await openedClient(transport, hosted.share.guestPairingCode.code, "Gus");
    expect(gus !== undefined && gus.workspace.readOnly, "Gus pairs with the guest code and opens the shared project read-only");
    if (gus === undefined) return;
    clients.push(gus);
    expect(await gus.session.whenConnected(), "Gus joins the collaboration room as a follower");
    expect(await waitUntil(() => ana.session.members.some(member => member.name === "Gus" && member.role === "guest")), "the editors list Gus as a guest");
    await moveTo(ana, "Torch", [6, 6, 0]);
    expect(await quiet(clients) && JSON.stringify(await positionOf(gus, "Torch")) === JSON.stringify([6, 6, 0]), "Gus follows Ana's edit as it happens");
    const before = await snapshotOf(ana);
    await moveTo(gus, "Torch", [0, 0, 9]);
    expect(await quiet(clients) && await snapshotOf(ana) === before && JSON.stringify(await positionOf(gus, "Torch")) === JSON.stringify([6, 6, 0]) && noticed(gus, READ_ONLY_GUEST_REASON),
        "Gus's own move is refused in his editor with the read-only reason and never reaches the editors");
    const sceneOnDisk = readFileSync(join(folder, ...SCENE_PATH.split("/")), "utf8");
    const refused = await messageOf(gus.files.write(SCENE_PATH, "{}"));
    expect(refused.includes("read-only guest") && readFileSync(join(folder, ...SCENE_PATH.split("/")), "utf8") === sceneOnDisk, `the server refuses Gus's direct file write (${refused})`);
    expect(ana.session.sendChat("hello everyone"), "Ana sends a chat message");
    expect(await waitUntil(() => [ben, gus].every(client => chatTexts(client).includes("hello everyone"))), "Ben and Gus receive Ana's message");
    expect(gus.session.sendChat("hi from the guest") && await waitUntil(() => chatTexts(ana).includes("hi from the guest") && chatTexts(ben).includes("hi from the guest")), "the guest chats back to both editors");
    const unread = [ana, ben, gus].map(client => client.session.unreadChat);
    expect(JSON.stringify(unread) === JSON.stringify([1, 2, 1]), `each member counts only the others' messages as unread (${unread.join()})`);
}

async function verifyTwoEditors(folder: string): Promise<void> {
    const hosted = await hostedShare(folder, undefined);
    const {server, share, listener} = hosted;
    const transport = plainTransport(originOf(hosted));
    const clients: Client[] = [];
    try {
        const ana = await openedClient(transport, share.pairingCode.code, "Ana");
        expect(ana !== undefined, "Ana pairs and opens the shared project");
        if (ana === undefined) return;
        clients.push(ana);
        await sleep(SOLO_GRACE_MS);
        expect(!ana.session.joined && ana.session.members.length === 0, "alone with the project, Ana's editor stays out of the collaboration room");
        const ben = await openedClient(transport, share.pairingCode.code, "Ben");
        expect(ben !== undefined, "Ben pairs and opens the shared project");
        if (ben === undefined) return;
        clients.push(ben);
        expect(await ana.session.whenConnected() && await ben.session.whenConnected(), "once Ben opens the project both editors join the room over WebSockets carrying their tokens");
        expect(await quiet(clients) && ana.session.members.map(member => member.name).sort().join() === "Ana,Ben", `both see each other (${ana.session.members.map(member => member.name).join()})`);

        const door = await entityNamed(ben, "Door");
        if (door !== undefined) ben.workspace.select([door]);
        const marked = await (async () => {
            const deadline = performance.now() + TIMEOUT_MS;
            while (ana.session.selectorsOf(SCENE_PATH, 2).length === 0 && performance.now() < deadline) await sleep(POLL_INTERVAL_MS);
            return ana.session.selectorsOf(SCENE_PATH, 2).map(member => member.name).join();
        })();
        expect(marked === "Ben", `Ana sees Ben's selection of the Door as his marker (${marked})`);

        const anaRename = ana.workspace.rename((await entityNamed(ana, "Door"))!, "Gate");
        const benRename = ben.workspace.rename((await entityNamed(ben, "Door"))!, "Portal");
        await Promise.all([anaRename, benRename, moveTo(ana, "Lamp", [9, 9, 0]), ben.workspace.createEmpty(null)]);
        await ana.workspace.createEmpty(null);
        expect(await quiet(clients), "the concurrent edits settle");
        const [anaSnapshot, benSnapshot] = await Promise.all([snapshotOf(ana), snapshotOf(ben)]);
        expect(anaSnapshot === benSnapshot, "both editors end with identical snapshots");
        const names = await namesIn(ana);
        expect(names.length === 5 && (names[1] === "Gate" || names[1] === "Portal"), `the Door carries the name the room ordered last, the same in both (${JSON.stringify(names)})`);
        const recordIds = (await ana.harnessed.client.request({op: "listEntities"})).entities.map(summary => summary.recordId);
        expect(new Set(recordIds).size === recordIds.length, `entities created by both editors got distinct record ids (${JSON.stringify(recordIds)})`);

        expect(await ana.workspace.scenes.save(), "Ana saves the shared scene");
        expect(await quiet(clients), "the save notice settles");
        expect(JSON.stringify(savedNames(folder)) === JSON.stringify(names), `the file on disk holds both editors' edits (${JSON.stringify(savedNames(folder))})`);
        expect(!ben.workspace.scenes.activeTab.dirty, "Ben's tab, holding the same content, is clean after Ana's save");

        await ben.workspace.rename((await entityNamed(ben, "Lamp"))!, "Torch");
        expect(await quiet(clients), "Ben's later edit settles");
        expect(await ben.workspace.scenes.save() && ben.prompts.askedTitles.length === 0, `Ben saves after Ana without a conflict prompt (${JSON.stringify(ben.prompts.askedTitles)})`);
        expect(await quiet(clients) && !ana.workspace.scenes.activeTab.dirty, "and Ana's tab is clean again after Ben's save");
        await verifyUndoRejoinAndNames(ana, ben);
        const errors = [ana, ben].flatMap(client => client.workspace.consoleLog.entries.filter(entry => entry.level === "error").map(entry => entry.text));
        expect(errors.length === 0, `no errors in either console (${JSON.stringify(errors)})`);
        await verifyGuestAndChat(hosted, transport, ana, ben, clients, folder);
    } finally {
        for (const client of clients) client.close();
        disposeEditorWorlds();
        listener.close();
        server.close();
    }
}

async function verifyOverTls(folder: string): Promise<void> {
    const tls = await shareTlsCredentialsOf(TLS_FILES);
    const fingerprint = certificateFingerprint(tls.certificate);
    const hosted = await hostedShare(folder, tls);
    const origin = originOf(hosted);
    const clients: Client[] = [];
    try {
        expect(origin.startsWith(`${HTTPS_SCHEME}://`), `the share listens over HTTPS (${origin})`);
        const unpinned = await remoteFetch(origin)("/__project/capabilities").then(() => "answered", () => "refused");
        expect(unpinned === "refused", "an editor that neither trusts nor pins the certificate cannot reach the share");
        const wrongPin = await messageOf(pinnedServerTls(origin, WRONG_FINGERPRINT));
        expect(wrongPin.includes(fingerprint), `a wrong pin is refused, naming the certificate's real fingerprint (${wrongPin})`);
        const transport = pinnedTransport(origin, await pinnedServerTls(origin, fingerprint));
        const ana = await openedClient(transport, hosted.share.pairingCode.code, "Ana");
        const ben = await openedClient(transport, hosted.share.pairingCode.code, "Ben");
        expect(ana !== undefined && ben !== undefined, "with the pinned fingerprint both editors pair and open the project over HTTPS");
        if (ana === undefined || ben === undefined) return;
        clients.push(ana, ben);
        expect(await ana.session.whenConnected() && await ben.session.whenConnected(), "both join the room");
        const socketUrls = [...ana.sockets, ...ben.sockets].map(socket => (socket as unknown as {readonly url: string}).url);
        expect(socketUrls.length > 0 && socketUrls.every(url => url.startsWith(`${SECURE_WEBSOCKET_SCHEME}://`)), `the room's sockets are WSS (${socketUrls.join()})`);
        await moveTo(ana, "Lamp", [3, 3, 3]);
        expect(await quiet(clients) && await snapshotOf(ana) === await snapshotOf(ben) && JSON.stringify(await positionOf(ben, "Lamp")) === JSON.stringify([3, 3, 3]), "an edit over the encrypted room reaches the other editor");
        expect(ben.session.sendChat("secure hello") && await waitUntil(() => chatTexts(ana).includes("secure hello")), "chat works over WSS");
    } finally {
        for (const client of clients) client.close();
        disposeEditorWorlds();
        hosted.listener.close();
        hosted.server.close();
    }
}

async function withFixture(verify: (folder: string) => Promise<void>, label: string): Promise<void> {
    const folder = mkdtempSync(join(FIXTURE_PARENT, FIXTURE_PREFIX));
    writeFixture(folder);
    try {
        await verify(folder);
    } catch (error) {
        expect(false, `${label}: ${errorText(error)}`);
    } finally {
        rmSync(folder, {recursive: true, force: true, maxRetries: FIXTURE_REMOVAL_RETRIES});
    }
}

async function main(): Promise<void> {
    if (globalWebSocketOrNone() === undefined) {
        log("collaboration session check: skipped, this runtime has no WebSocket client");
        process.exit(0);
    }
    mkdirSync(FIXTURE_PARENT, {recursive: true});
    await withFixture(verifyTwoEditors, "collaboration session");
    if (process.versions.bun === undefined) log("collaboration over TLS check: skipped, pinning a certificate uses bun's fetch and WebSocket TLS options");
    else await withFixture(verifyOverTls, "collaboration over TLS");
    if (failures > 0) {
        console.error(`${failures} collaboration session failures`);
        process.exit(1);
    }
    log("collaboration session OK");
    process.exit(0);
}

void main();
