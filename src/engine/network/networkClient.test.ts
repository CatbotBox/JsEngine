import {describe, expect, test} from "../testing/harness";
import type {World} from "../core";
import {consoleOverride} from "../debugging";
import {originalConsole} from "../debugging/originalConsole";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {registerEngineComponentSchemas} from "../scene/engineComponentSchemas";
import {SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../scene/sceneDocument";
import {SceneManager} from "../scene/sceneManager";
import {memoryNetworkUrl} from "../testing/memoryNetwork";
import {connectionIdsIn, NETWORK_SESSION_STEP_MS, NetworkSessions} from "../testing/networkSessions";
import type {ClientSession} from "../testing/networkSessions";
import {NetworkCloseReason} from "./networkCloseReason";
import {NetworkClientState} from "./networkClient";
import {NO_NETWORK_CONNECTION_ID} from "./networkConnection";
import {NetworkLink} from "./networkLink";
import {inputCommandLayoutOf} from "./inputCommandLayout";
import {NetworkMessageCodec} from "./networkMessageCodec";
import {
    NETWORK_PROTOCOL_VERSION,
    NetworkMessageKind,
    NetworkRejectReason,
    NO_REPORTED_INPUT_MARGIN_TICKS,
    NO_REPORTED_INPUT_TICK,
} from "./networkMessages";
import type {NetworkMessage, SnapshotMessage} from "./networkMessages";
import {replicationLayoutOf} from "./replicationLayout";
import {SnapshotWriter} from "./snapshotCodec";

const LOBBY_PATH = "scenes/lobby.scene.json";
const ARENA_PATH = "scenes/arena.scene.json";
const MISSING_PATH = "scenes/missing.scene.json";
const HANDSHAKE_MS = 100;
const ANY_FREE_PORT = 0;
const UNUSED_PORT = 4321;
const UNKNOWN_MESSAGE_KIND = 9;
const MISMATCH_DETAIL = "this server speaks version 7";
const FIRST_ID = 1;
const SECOND_ID = 2;
const SNAPSHOT_SERVER_TICK = 0x01020304;
const SNAPSHOT_WAIT_STEPS = 20;
const NO_LATE_INPUTS = 0;

function snapshotMessage(body: number[]): SnapshotMessage {
    return {
        kind: NetworkMessageKind.Snapshot,
        reportedInputTick: NO_REPORTED_INPUT_TICK,
        inputMarginTicks: NO_REPORTED_INPUT_MARGIN_TICKS,
        lateInputCount: NO_LATE_INPUTS,
        payload: new Uint8Array(body),
    };
}

function emptySnapshotBody(serverTick: number): number[] {
    const writer = new SnapshotWriter();
    writer.begin(serverTick);
    writer.prefabDefinitions(0);
    writer.despawnedGhosts(0);
    writer.spawnedGhosts(0);
    writer.fullStates(0);
    writer.deltas(0);
    return Array.from(writer.finish());
}

function sceneText(entityName: string): string {
    return JSON.stringify({
        format: SCENE_DOCUMENT_FORMAT,
        version: SCENE_DOCUMENT_VERSION,
        entities: [{id: 1, name: entityName, enabled: true, components: {LocalPosition: {xyz: [0, 0, 0]}}}],
    });
}

const SCENE_FILES: Readonly<Record<string, string>> = {[LOBBY_PATH]: sceneText("Lobby"), [ARENA_PATH]: sceneText("Arena")};

function scenesFor(world: World): SceneManager {
    const registry = new ComponentSchemaRegistry();
    registerEngineComponentSchemas(registry);
    return new SceneManager(world, registry);
}

interface HandDrivenServer {
    readonly url: string;
    readonly links: NetworkLink[];
}

function handDrivenServer(sessions: NetworkSessions): HandDrivenServer {
    const links: NetworkLink[] = [];
    const listener = sessions.network.serverTransport.listen(ANY_FREE_PORT, connection => {
        const link = new NetworkLink(sessions.network.now);
        link.accept(connection);
        links.push(link);
        return link;
    });
    return {url: memoryNetworkUrl(listener.port), links};
}

function ignore(): void {
}

async function consoleErrorsDuring(action: () => Promise<void>): Promise<string[]> {
    const errors: string[] = [];
    const methods: Record<string, (...args: unknown[]) => void> = {};
    for (const key in originalConsole) methods[key] = ignore;
    methods.error = (...args: unknown[]) => errors.push(args.map(String).join(" "));
    const recorder = methods as unknown as Console;
    consoleOverride.removeConsoleEventListener(originalConsole);
    consoleOverride.addConsoleEventListener(recorder);
    try {
        await action();
    } finally {
        consoleOverride.removeConsoleEventListener(recorder);
        consoleOverride.addConsoleEventListener(originalConsole);
    }
    return errors;
}

function stepUntilSnapshot(sessions: NetworkSessions, player: ClientSession): number[][] {
    for (let step = 0; step < SNAPSHOT_WAIT_STEPS && player.client.receivedSnapshots.length === 0; step++) sessions.run(NETWORK_SESSION_STEP_MS);
    return player.client.receivedSnapshots.map(payload => Array.from(payload));
}

function received(link: NetworkLink): NetworkMessage[] {
    const codec = new NetworkMessageCodec();
    const messages: NetworkMessage[] = [];
    for (let payload = link.receive(); payload !== undefined; payload = link.receive()) messages.push(codec.decode(payload));
    return messages;
}

describe("NetworkClient", () => {
    test("connects through Connecting and Handshaking to Connected", () => {
        const sessions = new NetworkSessions();
        const server = handDrivenServer(sessions);
        const player = sessions.clientWorld();
        expect(player.client.state).toBe(NetworkClientState.Disconnected);
        player.client.connect(server.url);
        expect(player.client.state).toBe(NetworkClientState.Connecting);
        expect(() => player.client.connect(server.url)).toThrow(`NetworkClient.connect(${server.url}): the client is connecting; disconnect first`);
        sessions.run(HANDSHAKE_MS);
        expect(player.client.state).toBe(NetworkClientState.Handshaking);
        const serverLink = server.links[0];
        expect(received(serverLink)).toEqual([{
            kind: NetworkMessageKind.Hello,
            protocolVersion: NETWORK_PROTOCOL_VERSION,
            replicationHash: replicationLayoutOf(undefined).hash,
            inputCommandHash: inputCommandLayoutOf(undefined, undefined).hash,
        }]);
        serverLink.send(new NetworkMessageCodec().encode({kind: NetworkMessageKind.Welcome, connectionId: SECOND_ID, scenePath: ""}));
        sessions.run(HANDSHAKE_MS);
        expect(player.client.state).toBe(NetworkClientState.Connected);
        expect(player.client.connectionId).toBe(SECOND_ID);
        expect(connectionIdsIn(player.world)).toEqual([SECOND_ID]);
    });

    test("a Snapshot received while Connected is queued for that update only", () => {
        const sessions = new NetworkSessions();
        const server = handDrivenServer(sessions);
        const player = sessions.clientWorld();
        player.client.connect(server.url);
        sessions.run(HANDSHAKE_MS);
        const codec = new NetworkMessageCodec();
        const serverLink = server.links[0];
        serverLink.send(codec.encode({kind: NetworkMessageKind.Welcome, connectionId: FIRST_ID, scenePath: ""}));
        sessions.run(HANDSHAKE_MS);
        expect(player.client.receivedSnapshots.length).toBe(0);
        serverLink.send(codec.encode(snapshotMessage(emptySnapshotBody(SNAPSHOT_SERVER_TICK))));
        expect(stepUntilSnapshot(sessions, player)).toEqual([emptySnapshotBody(SNAPSHOT_SERVER_TICK)]);
        sessions.run(NETWORK_SESSION_STEP_MS);
        expect(player.client.receivedSnapshots.length).toBe(0);
        expect(player.client.state).toBe(NetworkClientState.Connected);
    });

    test("a Snapshot before Welcome closes the link with MalformedMessage", () => {
        const sessions = new NetworkSessions();
        const server = handDrivenServer(sessions);
        const player = sessions.clientWorld();
        player.client.connect(server.url);
        sessions.run(HANDSHAKE_MS);
        server.links[0].send(new NetworkMessageCodec().encode(snapshotMessage(emptySnapshotBody(SNAPSHOT_SERVER_TICK))));
        sessions.run(HANDSHAKE_MS);
        expect(player.client.state).toBe(NetworkClientState.Disconnected);
        expect(player.client.closeReason).toBe(NetworkCloseReason.MalformedMessage);
        expect(player.client.closeDetail).toBe("received Snapshot while handshaking");
        expect(player.client.receivedSnapshots.length).toBe(0);
    });

    test("InputCommands from the server closes the link with MalformedMessage", () => {
        const sessions = new NetworkSessions();
        const server = handDrivenServer(sessions);
        const player = sessions.clientWorld();
        player.client.connect(server.url);
        sessions.run(HANDSHAKE_MS);
        const codec = new NetworkMessageCodec();
        server.links[0].send(codec.encode({kind: NetworkMessageKind.Welcome, connectionId: FIRST_ID, scenePath: ""}));
        server.links[0].send(codec.encode({kind: NetworkMessageKind.InputCommands, payload: new Uint8Array(0)}));
        sessions.run(HANDSHAKE_MS);
        expect(player.client.state).toBe(NetworkClientState.Disconnected);
        expect(player.client.closeReason).toBe(NetworkCloseReason.MalformedMessage);
        expect(player.client.closeDetail).toBe("received InputCommands, which only clients send");
    });

    test("a Reject ends Disconnected with the reason and the server's detail", () => {
        const sessions = new NetworkSessions();
        const server = handDrivenServer(sessions);
        const player = sessions.clientWorld();
        player.client.connect(server.url);
        sessions.run(HANDSHAKE_MS);
        server.links[0].send(new NetworkMessageCodec().encode({kind: NetworkMessageKind.Reject, reason: NetworkRejectReason.ProtocolMismatch, detail: MISMATCH_DETAIL}));
        sessions.run(HANDSHAKE_MS);
        expect(player.client.state).toBe(NetworkClientState.Disconnected);
        expect(player.client.rejectReason).toBe(NetworkRejectReason.ProtocolMismatch);
        expect(player.client.closeReason).toBe(NetworkCloseReason.ClosedLocally);
        expect(player.client.closeDetail).toBe(MISMATCH_DETAIL);
        expect(connectionIdsIn(player.world)).toEqual([]);
    });

    test("a malformed message from the server closes the link with MalformedMessage", () => {
        const sessions = new NetworkSessions();
        const server = handDrivenServer(sessions);
        const player = sessions.clientWorld();
        player.client.connect(server.url);
        sessions.run(HANDSHAKE_MS);
        server.links[0].send(new Uint8Array([UNKNOWN_MESSAGE_KIND]));
        sessions.run(HANDSHAKE_MS);
        expect(player.client.state).toBe(NetworkClientState.Disconnected);
        expect(player.client.closeReason).toBe(NetworkCloseReason.MalformedMessage);
        expect(player.client.closeDetail).toBe(`received a message of unknown kind ${UNKNOWN_MESSAGE_KIND}`);
    });

    test("a refused connection ends Disconnected with Refused, and the client can connect again", () => {
        const sessions = new NetworkSessions();
        const player = sessions.clientWorld();
        player.client.connect(memoryNetworkUrl(UNUSED_PORT));
        sessions.run(HANDSHAKE_MS);
        expect(player.client.state).toBe(NetworkClientState.Disconnected);
        expect(player.client.closeReason).toBe(NetworkCloseReason.Refused);
        const server = sessions.serverWorld();
        player.client.connect(server.url);
        sessions.run(HANDSHAKE_MS);
        expect(player.client.state).toBe(NetworkClientState.Connected);
        expect(player.client.closeReason).toBeUndefined();
        expect(player.client.connectionId).toBe(FIRST_ID);
    });

    test("disconnecting before the next update never opens a link", () => {
        const sessions = new NetworkSessions();
        const server = handDrivenServer(sessions);
        const player = sessions.clientWorld();
        player.client.connect(server.url);
        player.client.disconnect();
        sessions.run(HANDSHAKE_MS);
        expect(player.client.state).toBe(NetworkClientState.Disconnected);
        expect(player.client.closeReason).toBe(NetworkCloseReason.ClosedLocally);
        expect(player.client.connectionId).toBe(NO_NETWORK_CONNECTION_ID);
        expect(server.links).toEqual([]);
    });

    test("clients load the server's scene from Welcome, then follow its scene changes", async () => {
        const sessions = new NetworkSessions(SCENE_FILES);
        const server = sessions.serverWorld();
        const serverScenes = scenesFor(server.world);
        serverScenes.loadPrepared(await serverScenes.prepare(LOBBY_PATH));
        const first = sessions.clientWorld();
        const second = sessions.clientWorld();
        const firstScenes = scenesFor(first.world);
        const secondScenes = scenesFor(second.world);
        first.client.connect(server.url);
        second.client.connect(server.url);
        await sessions.runAndSettle(HANDSHAKE_MS);
        expect(firstScenes.active()?.path).toBe(LOBBY_PATH);
        expect(secondScenes.active()?.path).toBe(LOBBY_PATH);
        serverScenes.loadPrepared(await serverScenes.prepare(ARENA_PATH));
        await sessions.runAndSettle(HANDSHAKE_MS);
        expect(firstScenes.active()?.path).toBe(ARENA_PATH);
        expect(secondScenes.active()?.path).toBe(ARENA_PATH);
        expect(connectionIdsIn(first.world)).toEqual([first.client.connectionId]);
        expect(connectionIdsIn(server.world)).toEqual([FIRST_ID, SECOND_ID]);
    });

    test("a client already in the server's scene does not reload it", async () => {
        const sessions = new NetworkSessions(SCENE_FILES);
        const server = sessions.serverWorld();
        const serverScenes = scenesFor(server.world);
        serverScenes.loadPrepared(await serverScenes.prepare(LOBBY_PATH));
        const player = sessions.clientWorld();
        const playerScenes = scenesFor(player.world);
        const lobby = playerScenes.loadPrepared(await playerScenes.prepare(LOBBY_PATH)).handle;
        player.client.connect(server.url);
        await sessions.runAndSettle(HANDSHAKE_MS);
        expect(player.client.state).toBe(NetworkClientState.Connected);
        expect(playerScenes.active()).toEqual(lobby);
    });

    test("a scene that fails to load is logged with its path and the client stays connected", async () => {
        const sessions = new NetworkSessions(SCENE_FILES);
        const server = handDrivenServer(sessions);
        const player = sessions.clientWorld();
        scenesFor(player.world);
        player.client.connect(server.url);
        sessions.run(HANDSHAKE_MS);
        const errors = await consoleErrorsDuring(async () => {
            server.links[0].send(new NetworkMessageCodec().encode({kind: NetworkMessageKind.Welcome, connectionId: FIRST_ID, scenePath: MISSING_PATH}));
            await sessions.runAndSettle(HANDSHAKE_MS);
        });
        expect(player.client.state).toBe(NetworkClientState.Connected);
        expect(errors.length).toBe(1);
        expect(errors[0].startsWith(`NetworkClient: could not load the scene ${MISSING_PATH} the server asked for: `)).toBe(true);
    });
});
