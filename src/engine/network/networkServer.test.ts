import {describe, expect, test} from "../testing/harness";
import {Component} from "../core/component";
import type {World} from "../core";
import {componentSchema} from "../scene/componentSchemaBuilder";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {registerEngineComponentSchemas} from "../scene/engineComponentSchemas";
import type {Int} from "../scene/fieldTypeAliases";
import {prefabSpawnerOf} from "../scene/prefabSpawner";
import {platformSceneAssetLoader} from "../scene/sceneAssets";
import {connectionIdsIn, NetworkSessions} from "../testing/networkSessions";
import {NetworkCloseReason} from "./networkCloseReason";
import {NetworkClientState} from "./networkClient";
import {NO_NETWORK_CONNECTION_ID} from "./networkConnection";
import {DEFAULT_NETWORK_LINK_SETTINGS, NetworkLink, NetworkLinkState} from "./networkLink";
import type {NetworkLinkSettings} from "./networkLink";
import {NetworkMessageCodec} from "./networkMessageCodec";
import {NETWORK_PROTOCOL_VERSION, NetworkMessageKind, NetworkRejectReason} from "./networkMessages";
import type {NetworkMessage} from "./networkMessages";
import {NetworkServer, replicationHashText} from "./networkServer";
import {NetworkSettings} from "./networkSettings";
import {NetworkStats} from "./networkStats";
import {inputCommandLayoutOf} from "./inputCommandLayout";
import {replicationLayoutOf} from "./replicationLayout";

const HANDSHAKE_MS = 100;
const OTHER_PROTOCOL_VERSION = NETWORK_PROTOCOL_VERSION + 1;
const UNKNOWN_MESSAGE_KIND = 9;
const PING_INTERVAL_MS = 50;
const TIMEOUT_MS = 500;
const PAST_TIMEOUT_MS = 800;
const ANY_FREE_PORT = 0;
const FIRST_PORT = 1;
const FIRST_ID = 1;
const SECOND_ID = 2;
const ONE_CONNECTION = 1;
const TWO_CONNECTIONS = 2;
const NO_CONNECTIONS = 0;
const QUICK_TIMEOUT: NetworkLinkSettings = {...DEFAULT_NETWORK_LINK_SETTINGS, pingIntervalMs: PING_INTERVAL_MS, timeoutMs: TIMEOUT_MS};
const FIRST_PROTOCOL_VERSION = 1;
const OTHER_REPLICATION_HASH = 0x12345678;
const STARTING_HIT_POINTS = 3;
const POSITION_STEP = 0.03125;
const HELLO_PAYLOAD_BYTES = 11;
const STATS_WINDOW_PASSED_MS = 1100;

class Health extends Component {
    public hitPoints: Int = STARTING_HIT_POINTS;
}

function emptyLayoutHash(): number {
    return replicationLayoutOf(undefined).hash;
}

function emptyInputCommandHash(): number {
    return inputCommandLayoutOf(undefined, undefined).hash;
}

function engineRegistry(): ComponentSchemaRegistry {
    const registry = new ComponentSchemaRegistry();
    registerEngineComponentSchemas(registry);
    return registry;
}

function registryWithHealth(): ComponentSchemaRegistry {
    const registry = engineRegistry();
    registry.register(componentSchema(Health, "Health").integer("hitPoints").replicated().build());
    return registry;
}

function useRegistry(world: World, registry: ComponentSchemaRegistry): void {
    prefabSpawnerOf(world, registry, platformSceneAssetLoader({files: world.platform.files, inflate: world.platform.inflate}));
}

function openRawLink(sessions: NetworkSessions, url: string): NetworkLink {
    const link = new NetworkLink(sessions.network.now);
    link.connect(sessions.network.clientTransport, url);
    sessions.run(HANDSHAKE_MS);
    expect(link.state).toBe(NetworkLinkState.Open);
    return link;
}

function received(link: NetworkLink): NetworkMessage[] {
    const codec = new NetworkMessageCodec();
    const messages: NetworkMessage[] = [];
    for (let payload = link.receive(); payload !== undefined; payload = link.receive()) messages.push(codec.decode(payload));
    return messages;
}

describe("NetworkServer", () => {
    test("two clients join with distinct ids, and both sides hold one connection entity per joined connection", () => {
        const sessions = new NetworkSessions();
        const server = sessions.serverWorld();
        const first = sessions.clientWorld();
        const second = sessions.clientWorld();
        first.client.connect(server.url);
        second.client.connect(server.url);
        sessions.run(HANDSHAKE_MS);
        expect(first.client.state).toBe(NetworkClientState.Connected);
        expect(second.client.state).toBe(NetworkClientState.Connected);
        const ids = [first.client.connectionId, second.client.connectionId].sort((a, b) => a - b);
        expect(ids).toEqual([FIRST_ID, SECOND_ID]);
        expect(server.server.connectionCount).toBe(TWO_CONNECTIONS);
        expect(connectionIdsIn(server.world)).toEqual(ids);
        expect(connectionIdsIn(first.world)).toEqual([first.client.connectionId]);
        expect(connectionIdsIn(second.world)).toEqual([second.client.connectionId]);
    });

    test("ids are never reused within a server's life", () => {
        const sessions = new NetworkSessions();
        const server = sessions.serverWorld();
        const player = sessions.clientWorld();
        player.client.connect(server.url);
        sessions.run(HANDSHAKE_MS);
        player.client.disconnect();
        sessions.run(HANDSHAKE_MS);
        player.client.connect(server.url);
        sessions.run(HANDSHAKE_MS);
        expect(player.client.connectionId).toBe(SECOND_ID);
        expect(connectionIdsIn(server.world)).toEqual([SECOND_ID]);
    });

    test("a Hello with another protocol version gets Reject{ProtocolMismatch} and a closed link, and no entity", () => {
        const sessions = new NetworkSessions();
        const server = sessions.serverWorld();
        const link = openRawLink(sessions, server.url);
        link.send(new NetworkMessageCodec().encode({
            kind: NetworkMessageKind.Hello,
            protocolVersion: OTHER_PROTOCOL_VERSION,
            replicationHash: emptyLayoutHash(),
            inputCommandHash: emptyInputCommandHash(),
        }));
        sessions.run(HANDSHAKE_MS);
        link.update();
        expect(received(link)).toEqual([{
            kind: NetworkMessageKind.Reject,
            reason: NetworkRejectReason.ProtocolMismatch,
            detail: `the client speaks network protocol version ${OTHER_PROTOCOL_VERSION}, this server speaks version ${NETWORK_PROTOCOL_VERSION}`,
        }]);
        expect(link.state).toBe(NetworkLinkState.Closed);
        expect(link.closeReason).toBe(NetworkCloseReason.ClosedByPeer);
        expect(server.server.connectionCount).toBe(NO_CONNECTIONS);
        expect(connectionIdsIn(server.world)).toEqual([]);
    });

    test("a first-version Hello, without a replication hash, still gets Reject{ProtocolMismatch}", () => {
        const sessions = new NetworkSessions();
        const server = sessions.serverWorld();
        const link = openRawLink(sessions, server.url);
        link.send(new Uint8Array([NetworkMessageKind.Hello, FIRST_PROTOCOL_VERSION, 0]));
        sessions.run(HANDSHAKE_MS);
        link.update();
        expect(received(link)).toEqual([{
            kind: NetworkMessageKind.Reject,
            reason: NetworkRejectReason.ProtocolMismatch,
            detail: `the client speaks network protocol version ${FIRST_PROTOCOL_VERSION}, this server speaks version ${NETWORK_PROTOCOL_VERSION}`,
        }]);
        expect(connectionIdsIn(server.world)).toEqual([]);
    });

    test("a Hello whose replication hash differs from the server's layout gets Reject{ReplicationMismatch} naming both hashes", () => {
        const sessions = new NetworkSessions();
        const server = sessions.serverWorld();
        const link = openRawLink(sessions, server.url);
        link.send(new NetworkMessageCodec().encode({
            kind: NetworkMessageKind.Hello,
            protocolVersion: NETWORK_PROTOCOL_VERSION,
            replicationHash: OTHER_REPLICATION_HASH,
            inputCommandHash: emptyInputCommandHash(),
        }));
        sessions.run(HANDSHAKE_MS);
        link.update();
        expect(received(link)).toEqual([{
            kind: NetworkMessageKind.Reject,
            reason: NetworkRejectReason.ReplicationMismatch,
            detail: `the client's replicated schemas hash to ${replicationHashText(OTHER_REPLICATION_HASH)}, this server's to ${replicationHashText(emptyLayoutHash())}; both sides must register the same replicated components and fields`,
        }]);
        expect(link.state).toBe(NetworkLinkState.Closed);
        expect(connectionIdsIn(server.world)).toEqual([]);
    });

    test("worlds whose registries replicate the same schemas join, and a client replicating another component is rejected", () => {
        const sessions = new NetworkSessions();
        const server = sessions.serverWorld();
        useRegistry(server.world, engineRegistry());
        const matching = sessions.clientWorld();
        useRegistry(matching.world, engineRegistry());
        const mismatched = sessions.clientWorld();
        useRegistry(mismatched.world, registryWithHealth());
        matching.client.connect(server.url);
        mismatched.client.connect(server.url);
        sessions.run(HANDSHAKE_MS);
        const serverHash = server.server.replicationLayout.hash;
        expect(serverHash).toBe(replicationLayoutOf(engineRegistry()).hash);
        expect(serverHash === emptyLayoutHash()).toBe(false);
        expect(matching.client.replicationLayout.hash).toBe(serverHash);
        expect(matching.client.state).toBe(NetworkClientState.Connected);
        expect(mismatched.client.state).toBe(NetworkClientState.Disconnected);
        expect(mismatched.client.rejectReason).toBe(NetworkRejectReason.ReplicationMismatch);
        expect(mismatched.client.closeDetail.startsWith(`the client's replicated schemas hash to ${replicationHashText(mismatched.client.replicationLayout.hash)}`)).toBe(true);
        expect(connectionIdsIn(server.world)).toEqual([matching.client.connectionId]);
    });

    test("a client whose NetworkSettings.positionQuantizeStep differs from the server's is rejected with ReplicationMismatch, and a matching one joins", () => {
        const sessions = new NetworkSessions();
        const server = sessions.serverWorld();
        useRegistry(server.world, engineRegistry());
        server.world.resources.getOrCreate(NetworkSettings).positionQuantizeStep = POSITION_STEP;
        const matching = sessions.clientWorld();
        useRegistry(matching.world, engineRegistry());
        matching.world.resources.getOrCreate(NetworkSettings).positionQuantizeStep = POSITION_STEP;
        const exact = sessions.clientWorld();
        useRegistry(exact.world, engineRegistry());
        matching.client.connect(server.url);
        exact.client.connect(server.url);
        sessions.run(HANDSHAKE_MS);
        expect(server.server.replicationLayout.hash).toBe(replicationLayoutOf(engineRegistry(), POSITION_STEP).hash);
        expect(matching.client.state).toBe(NetworkClientState.Connected);
        expect(exact.client.state).toBe(NetworkClientState.Disconnected);
        expect(exact.client.rejectReason).toBe(NetworkRejectReason.ReplicationMismatch);
        expect(connectionIdsIn(server.world)).toEqual([matching.client.connectionId]);
    });

    test("NetworkStats on the server counts joined connections, the mean round trip over them and the payload bytes in the last second", () => {
        const sessions = new NetworkSessions();
        const server = sessions.serverWorld(QUICK_TIMEOUT);
        const first = sessions.clientWorld(QUICK_TIMEOUT);
        const second = sessions.clientWorld(QUICK_TIMEOUT);
        first.client.connect(server.url);
        second.client.connect(server.url);
        sessions.run(HANDSHAKE_MS);
        const stats = server.world.resources.get(NetworkStats);
        expect(stats.connectionCount).toBe(TWO_CONNECTIONS);
        expect(stats.roundTripMs).toBe(0);
        expect(stats.bytesReceivedPerSecond).toBe(2 * HELLO_PAYLOAD_BYTES);
        expect(stats.bytesSentPerSecond > 0 && stats.bytesSentPerSecond <= server.server.sentPayloadBytes).toBe(true);
        first.client.disconnect();
        sessions.run(HANDSHAKE_MS);
        expect(stats.connectionCount).toBe(ONE_CONNECTION);
        expect(server.server.receivedPayloadBytes).toBe(2 * HELLO_PAYLOAD_BYTES);
        sessions.run(STATS_WINDOW_PASSED_MS);
        expect(stats.bytesReceivedPerSecond).toBe(0);
        expect(stats.bytesSentPerSecond > 0).toBe(true);
    });

    test("a message other than Hello before the handshake, or a malformed one, closes the link with MalformedMessage", () => {
        const sessions = new NetworkSessions();
        const server = sessions.serverWorld();
        const early = openRawLink(sessions, server.url);
        const garbled = openRawLink(sessions, server.url);
        early.send(new NetworkMessageCodec().encode({kind: NetworkMessageKind.LoadScene, scenePath: ""}));
        garbled.send(new Uint8Array([UNKNOWN_MESSAGE_KIND]));
        sessions.run(HANDSHAKE_MS);
        expect(early.state).toBe(NetworkLinkState.Closed);
        expect(garbled.state).toBe(NetworkLinkState.Closed);
        expect(connectionIdsIn(server.world)).toEqual([]);
    });

    test("a joined peer that sends a malformed message is closed and its entity destroyed", () => {
        const sessions = new NetworkSessions();
        const server = sessions.serverWorld();
        const link = openRawLink(sessions, server.url);
        link.send(new NetworkMessageCodec().encode({
            kind: NetworkMessageKind.Hello,
            protocolVersion: NETWORK_PROTOCOL_VERSION,
            replicationHash: emptyLayoutHash(),
            inputCommandHash: emptyInputCommandHash(),
        }));
        sessions.run(HANDSHAKE_MS);
        expect(connectionIdsIn(server.world)).toEqual([FIRST_ID]);
        const joined = server.server.connections[0].link;
        link.send(new Uint8Array([UNKNOWN_MESSAGE_KIND]));
        sessions.run(HANDSHAKE_MS);
        expect(joined.closeReason).toBe(NetworkCloseReason.MalformedMessage);
        expect(joined.closeDetail).toBe(`received a message of unknown kind ${UNKNOWN_MESSAGE_KIND}`);
        expect(link.state).toBe(NetworkLinkState.Closed);
        expect(connectionIdsIn(server.world)).toEqual([]);
    });

    test("a client's disconnect destroys its entity on both sides", () => {
        const sessions = new NetworkSessions();
        const server = sessions.serverWorld();
        const leaving = sessions.clientWorld();
        const staying = sessions.clientWorld();
        leaving.client.connect(server.url);
        staying.client.connect(server.url);
        sessions.run(HANDSHAKE_MS);
        const stayingId = staying.client.connectionId;
        leaving.client.disconnect();
        sessions.run(HANDSHAKE_MS);
        expect(leaving.client.state).toBe(NetworkClientState.Disconnected);
        expect(leaving.client.closeReason).toBe(NetworkCloseReason.ClosedLocally);
        expect(leaving.client.connectionId).toBe(NO_NETWORK_CONNECTION_ID);
        expect(connectionIdsIn(leaving.world)).toEqual([]);
        expect(connectionIdsIn(server.world)).toEqual([stayingId]);
        expect(server.server.connectionCount).toBe(ONE_CONNECTION);
    });

    test("a silent network times both sides out and drops their entities", () => {
        const sessions = new NetworkSessions();
        const server = sessions.serverWorld(QUICK_TIMEOUT);
        const player = sessions.clientWorld(QUICK_TIMEOUT);
        player.client.connect(server.url);
        sessions.run(HANDSHAKE_MS);
        expect(connectionIdsIn(server.world)).toEqual([FIRST_ID]);
        sessions.run(PAST_TIMEOUT_MS);
        expect(player.client.state).toBe(NetworkClientState.Connected);
        sessions.network.disconnectSilently();
        sessions.run(PAST_TIMEOUT_MS);
        expect(player.client.state).toBe(NetworkClientState.Disconnected);
        expect(player.client.closeReason).toBe(NetworkCloseReason.TimedOut);
        expect(connectionIdsIn(player.world)).toEqual([]);
        expect(connectionIdsIn(server.world)).toEqual([]);
    });

    test("a pending link that never says Hello times out and is dropped", () => {
        const sessions = new NetworkSessions();
        const server = sessions.serverWorld(QUICK_TIMEOUT);
        openRawLink(sessions, server.url);
        expect(server.server.pendingCount).toBe(ONE_CONNECTION);
        sessions.network.disconnectSilently();
        sessions.run(PAST_TIMEOUT_MS);
        expect(server.server.pendingCount).toBe(NO_CONNECTIONS);
        expect(connectionIdsIn(server.world)).toEqual([]);
    });

    test("listening twice throws, and close closes every link and the listener", () => {
        const sessions = new NetworkSessions();
        const server = sessions.serverWorld();
        const player = sessions.clientWorld();
        player.client.connect(server.url);
        sessions.run(HANDSHAKE_MS);
        expect(() => server.server.listen(sessions.network.serverTransport, ANY_FREE_PORT, DEFAULT_NETWORK_LINK_SETTINGS, sessions.network.now))
            .toThrow(`this NetworkServer already listens on port ${FIRST_PORT}`);
        server.server.close();
        expect(server.server.isListening).toBe(false);
        sessions.run(HANDSHAKE_MS);
        expect(player.client.state).toBe(NetworkClientState.Disconnected);
        expect(player.client.closeReason).toBe(NetworkCloseReason.ClosedByPeer);
        expect(connectionIdsIn(server.world)).toEqual([]);
        expect(server.world.resources.get(NetworkServer).connectionCount).toBe(NO_CONNECTIONS);
    });
});
