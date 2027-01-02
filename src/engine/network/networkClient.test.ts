import {describe, expect, test} from "../testing/harness";
import type {World} from "../core";
import {capturedConsole} from "../testing/consoleCapture";
import {engineRegistry} from "../testing/engineRegistry";
import {handDrivenServer, receivedMessages, sendMessage, snapshotWithoutInputReport} from "../testing/handDrivenServer";
import {memoryNetworkUrl} from "../testing/memoryNetwork";
import {connectionIdsIn, NETWORK_SESSION_STEP_MS, NetworkSessions} from "../testing/networkSessions";
import type {ClientSession} from "../testing/networkSessions";
import {sceneText} from "../testing/sceneDocuments";
import {SceneManager} from "../scene/sceneManager";
import {inputCommandLayoutOf} from "./inputCommandLayout";
import {NetworkClientState} from "./networkClient";
import {NetworkCloseReason} from "./networkCloseReason";
import {NO_NETWORK_CONNECTION_ID} from "./networkConnection";
import type {NetworkLink} from "./networkLink";
import {UNEXPECTED_GAME_MESSAGE} from "./networkMessageReceiving";
import {NETWORK_PROTOCOL_VERSION, NetworkMessageKind, NetworkRejectReason} from "./networkMessages";
import type {NetworkMessage} from "./networkMessages";
import {replicationLayoutOf} from "./replicationLayout";

const LOBBY_PATH = "scenes/lobby.scene.json";
const ARENA_PATH = "scenes/arena.scene.json";
const MISSING_PATH = "scenes/missing.scene.json";
const HANDSHAKE_MS = 100;
const UNUSED_PORT = 4321;
const UNKNOWN_MESSAGE_KIND = 99;
const MISMATCH_DETAIL = "this server speaks version 7";
const FIRST_ID = 1;
const SECOND_ID = 2;
const EMPTY_SNAPSHOT_BODY = [4, 3, 2, 1, 0, 0, 0, 0, 0];
const SNAPSHOT_WAIT_STEPS = 20;
const SCENE_FILES: Readonly<Record<string, string>> = {[LOBBY_PATH]: sceneText({name: "Lobby"}), [ARENA_PATH]: sceneText({name: "Arena"})};
const WELCOME: NetworkMessage = {kind: NetworkMessageKind.Welcome, connectionId: FIRST_ID, scenePath: ""};
const SNAPSHOT = snapshotWithoutInputReport(new Uint8Array(EMPTY_SNAPSHOT_BODY));

function scenesFor(world: World): SceneManager {
    return new SceneManager(world, engineRegistry());
}

interface DialledClient extends ClientSession {
    readonly sessions: NetworkSessions;
    readonly serverLink: NetworkLink;
}

function dialledClient(files?: Readonly<Record<string, string>>): DialledClient {
    const sessions = new NetworkSessions(files);
    const server = handDrivenServer(sessions);
    const player = sessions.clientWorld();
    player.client.connect(server.url);
    sessions.run(HANDSHAKE_MS);
    return {...player, sessions, serverLink: server.links[0]};
}

describe("NetworkClient", () => {
    test("connects through Connecting and Handshaking to Connected", () => {
        const sessions = new NetworkSessions();
        const server = handDrivenServer(sessions);
        const {client, world} = sessions.clientWorld();
        expect(client.state).toBe(NetworkClientState.Disconnected);
        client.connect(server.url);
        expect(client.state).toBe(NetworkClientState.Connecting);
        expect(() => client.connect(server.url)).toThrow(`NetworkClient.connect(${server.url}): the client is connecting; disconnect first`);
        sessions.run(HANDSHAKE_MS);
        expect(client.state).toBe(NetworkClientState.Handshaking);
        expect(receivedMessages(server.links[0])).toEqual([{
            kind: NetworkMessageKind.Hello,
            protocolVersion: NETWORK_PROTOCOL_VERSION,
            replicationHash: replicationLayoutOf(undefined).hash,
            inputCommandHash: inputCommandLayoutOf(undefined, undefined).hash,
        }]);
        sendMessage(server.links[0], {kind: NetworkMessageKind.Welcome, connectionId: SECOND_ID, scenePath: ""});
        sessions.run(HANDSHAKE_MS);
        expect([client.state, client.connectionId, connectionIdsIn(world)]).toEqual([NetworkClientState.Connected, SECOND_ID, [SECOND_ID]]);
    });

    test("a Snapshot received while Connected is queued for that update only", () => {
        const {sessions, client, serverLink} = dialledClient();
        sendMessage(serverLink, WELCOME);
        sessions.run(HANDSHAKE_MS);
        expect(client.receivedSnapshots.length).toBe(0);
        sendMessage(serverLink, SNAPSHOT);
        for (let step = 0; step < SNAPSHOT_WAIT_STEPS && client.receivedSnapshots.length === 0; step++) sessions.run(NETWORK_SESSION_STEP_MS);
        expect(client.receivedSnapshots.map(payload => Array.from(payload))).toEqual([EMPTY_SNAPSHOT_BODY]);
        sessions.run(NETWORK_SESSION_STEP_MS);
        expect([client.receivedSnapshots.length, client.state]).toEqual([0, NetworkClientState.Connected]);
    });

    const misbehaviours: readonly {readonly what: string, readonly send: (link: NetworkLink) => void, readonly detail: string}[] = [
        {what: "a Snapshot before Welcome", send: link => sendMessage(link, SNAPSHOT), detail: "received Snapshot while handshaking"},
        {
            what: "InputCommands from the server",
            send: link => {
                sendMessage(link, WELCOME);
                sendMessage(link, {kind: NetworkMessageKind.InputCommands, payload: new Uint8Array(0)});
            },
            detail: "received InputCommands, which only clients send",
        },
        {
            what: "a GameMessage to a client whose game takes none",
            send: link => {
                sendMessage(link, WELCOME);
                sendMessage(link, {kind: NetworkMessageKind.GameMessage, payload: new Uint8Array(0)});
            },
            detail: UNEXPECTED_GAME_MESSAGE,
        },
        {what: "a message of an unknown kind", send: link => link.send(new Uint8Array([UNKNOWN_MESSAGE_KIND])), detail: `received a message of unknown kind ${UNKNOWN_MESSAGE_KIND}`},
    ];
    for (const {what, send, detail} of misbehaviours) {
        test(`${what} closes the link with MalformedMessage`, () => {
            const {sessions, client, serverLink} = dialledClient();
            send(serverLink);
            sessions.run(HANDSHAKE_MS);
            expect([client.state, client.closeReason, client.closeDetail, client.receivedSnapshots.length]).toEqual([NetworkClientState.Disconnected, NetworkCloseReason.MalformedMessage, detail, 0]);
        });
    }

    test("a Reject ends Disconnected with the reason and the server's detail", () => {
        const {sessions, client, world, serverLink} = dialledClient();
        sendMessage(serverLink, {kind: NetworkMessageKind.Reject, reason: NetworkRejectReason.ProtocolMismatch, detail: MISMATCH_DETAIL});
        sessions.run(HANDSHAKE_MS);
        expect([client.state, client.rejectReason, client.closeReason, client.closeDetail])
            .toEqual([NetworkClientState.Disconnected, NetworkRejectReason.ProtocolMismatch, NetworkCloseReason.ClosedLocally, MISMATCH_DETAIL]);
        expect(connectionIdsIn(world)).toEqual([]);
    });

    test("a refused connection ends Disconnected with Refused, and the client can connect again", () => {
        const sessions = new NetworkSessions();
        const {client} = sessions.clientWorld(), unusedUrl = memoryNetworkUrl(UNUSED_PORT);
        expect(client.latestUrlOrNone).toBe(undefined);
        client.connect(unusedUrl);
        sessions.run(HANDSHAKE_MS);
        expect([client.state, client.closeReason, client.latestUrlOrNone]).toEqual([NetworkClientState.Disconnected, NetworkCloseReason.Refused, unusedUrl]);
        client.connect(sessions.serverWorld().url);
        sessions.run(HANDSHAKE_MS);
        expect([client.state, client.closeReason, client.connectionId]).toEqual([NetworkClientState.Connected, undefined, FIRST_ID]);
    });

    test("disconnecting before the next update never opens a link", () => {
        const sessions = new NetworkSessions();
        const server = handDrivenServer(sessions);
        const {client} = sessions.clientWorld();
        client.connect(server.url);
        client.disconnect();
        sessions.run(HANDSHAKE_MS);
        expect([client.state, client.closeReason, client.connectionId, server.links.length]).toEqual([NetworkClientState.Disconnected, NetworkCloseReason.ClosedLocally, NO_NETWORK_CONNECTION_ID, 0]);
    });

    test("clients load the server's scene from Welcome unless they are in it, then follow its scene changes", async () => {
        const sessions = new NetworkSessions(SCENE_FILES);
        const server = sessions.serverWorld();
        const serverScenes = scenesFor(server.world);
        serverScenes.loadPrepared(await serverScenes.prepare(LOBBY_PATH));
        const newcomer = sessions.clientWorld(), waiting = sessions.clientWorld();
        const newcomerScenes = scenesFor(newcomer.world), waitingScenes = scenesFor(waiting.world);
        const lobby = waitingScenes.loadPrepared(await waitingScenes.prepare(LOBBY_PATH)).handle;
        newcomer.client.connect(server.url);
        waiting.client.connect(server.url);
        await sessions.runAndSettle(HANDSHAKE_MS);
        expect(newcomerScenes.active()?.path).toBe(LOBBY_PATH);
        expect(waitingScenes.active()).toEqual(lobby);
        serverScenes.loadPrepared(await serverScenes.prepare(ARENA_PATH));
        await sessions.runAndSettle(HANDSHAKE_MS);
        expect([newcomerScenes.active()?.path, waitingScenes.active()?.path]).toEqual([ARENA_PATH, ARENA_PATH]);
        expect(connectionIdsIn(newcomer.world)).toEqual([newcomer.client.connectionId]);
        expect(connectionIdsIn(server.world)).toEqual([FIRST_ID, SECOND_ID]);
    });

    test("a scene that fails to load is logged with its path and the client stays connected", async () => {
        const {sessions, client, world, serverLink} = dialledClient(SCENE_FILES);
        scenesFor(world);
        const {errors} = await capturedConsole(async () => {
            sendMessage(serverLink, {kind: NetworkMessageKind.Welcome, connectionId: FIRST_ID, scenePath: MISSING_PATH});
            await sessions.runAndSettle(HANDSHAKE_MS);
        });
        expect([client.state, errors.length]).toEqual([NetworkClientState.Connected, 1]);
        expect(errors[0].startsWith(`NetworkClient: could not load the scene ${MISSING_PATH} the server asked for: `)).toBe(true);
    });
});
