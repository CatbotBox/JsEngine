import {describe, expect, test} from "../testing/harness";
import type {World} from "../core";
import {Component} from "../core/component";
import {componentSchema} from "../scene/componentSchemaBuilder";
import type {Int} from "../scene/fieldTypeAliases";
import {SceneManager} from "../scene/sceneManager";
import {engineRegistry} from "../testing/engineRegistry";
import {receivedMessages, sendMessage} from "../testing/handDrivenServer";
import {connectionIdsIn, NetworkSessions} from "../testing/networkSessions";
import type {ClientSession} from "../testing/networkSessions";
import {inputCommandLayoutOf} from "./inputCommandLayout";
import {NetworkClientState} from "./networkClient";
import {NetworkCloseReason} from "./networkCloseReason";
import {NO_NETWORK_CONNECTION_ID} from "./networkConnection";
import {DEFAULT_NETWORK_LINK_SETTINGS, NetworkLink, NetworkLinkState} from "./networkLink";
import type {NetworkLinkSettings} from "./networkLink";
import {NETWORK_PROTOCOL_VERSION, NetworkMessageKind, NetworkRejectReason} from "./networkMessages";
import type {HelloMessage} from "./networkMessages";
import {replicationHashText} from "./networkServer";
import {NetworkSettings} from "./networkSettings";
import {NetworkStats} from "./networkStats";
import {replicationLayoutOf} from "./replicationLayout";

const HANDSHAKE_MS = 100;
const UNKNOWN_MESSAGE_KIND = 9;
const PAST_TIMEOUT_MS = 800;
const ANY_FREE_PORT = 0;
const FIRST_ID = 1;
const SECOND_ID = 2;
const QUICK_TIMEOUT: NetworkLinkSettings = {...DEFAULT_NETWORK_LINK_SETTINGS, pingIntervalMs: 50, timeoutMs: 500};
const OTHER_REPLICATION_HASH = 0x12345678;
const POSITION_STEP = 0.03125;
const HELLO_PAYLOAD_BYTES = 11;
const STATS_WINDOW_PASSED_MS = 1100;
const HELLO: HelloMessage = {
    kind: NetworkMessageKind.Hello,
    protocolVersion: NETWORK_PROTOCOL_VERSION,
    replicationHash: replicationLayoutOf(undefined).hash,
    inputCommandHash: inputCommandLayoutOf(undefined, undefined).hash,
};

class Health extends Component {
    public hitPoints: Int = 3;
}

function openRawLink(sessions: NetworkSessions, url: string): NetworkLink {
    const link = new NetworkLink(sessions.network.now);
    link.connect(sessions.network.clientTransport, url);
    sessions.run(HANDSHAKE_MS);
    expect(link.state).toBe(NetworkLinkState.Open);
    return link;
}

describe("NetworkServer", () => {
    test("each joined client has its own id and a connection entity on both sides, gone when it disconnects; ids are never reused", () => {
        const sessions = new NetworkSessions();
        const server = sessions.serverWorld();
        const leaving = sessions.clientWorld(), staying = sessions.clientWorld();
        leaving.client.connect(server.url);
        staying.client.connect(server.url);
        sessions.run(HANDSHAKE_MS);
        const stayingId = staying.client.connectionId;
        expect([leaving.client.connectionId, stayingId].sort()).toEqual([FIRST_ID, SECOND_ID]);
        expect([server.server.connectionCount, connectionIdsIn(server.world)]).toEqual([2, [FIRST_ID, SECOND_ID]]);
        expect([connectionIdsIn(leaving.world), connectionIdsIn(staying.world)]).toEqual([[leaving.client.connectionId], [stayingId]]);

        leaving.client.disconnect();
        sessions.run(HANDSHAKE_MS);
        expect([leaving.client.state, leaving.client.closeReason, leaving.client.connectionId]).toEqual([NetworkClientState.Disconnected, NetworkCloseReason.ClosedLocally, NO_NETWORK_CONNECTION_ID]);
        expect([connectionIdsIn(leaving.world), connectionIdsIn(server.world), server.server.connectionCount]).toEqual([[], [stayingId], 1]);

        leaving.client.connect(server.url);
        sessions.run(HANDSHAKE_MS);
        expect(leaving.client.connectionId).toBe(SECOND_ID + 1);
    });

    const versionDetail = (version: number) => `the client speaks network protocol version ${version}, this server speaks version ${NETWORK_PROTOCOL_VERSION}`;
    const refusedHellos: readonly {readonly what: string, readonly send: (link: NetworkLink) => void, readonly reason: NetworkRejectReason, readonly detail: string}[] = [
        {
            what: "another protocol version",
            send: link => sendMessage(link, {...HELLO, protocolVersion: NETWORK_PROTOCOL_VERSION + 1}),
            reason: NetworkRejectReason.ProtocolMismatch, detail: versionDetail(NETWORK_PROTOCOL_VERSION + 1),
        },
        {
            what: "the first version, which has no hashes",
            send: link => link.send(new Uint8Array([NetworkMessageKind.Hello, 1, 0])),
            reason: NetworkRejectReason.ProtocolMismatch, detail: versionDetail(1),
        },
        {
            what: "another replication hash",
            send: link => sendMessage(link, {...HELLO, replicationHash: OTHER_REPLICATION_HASH}),
            reason: NetworkRejectReason.ReplicationMismatch,
            detail: `the client's replicated schemas hash to ${replicationHashText(OTHER_REPLICATION_HASH)}, this server's to ${replicationHashText(HELLO.replicationHash)}; both sides must register the same replicated components and fields`,
        },
    ];
    for (const {what, send, reason, detail} of refusedHellos) {
        test(`a Hello with ${what} gets a Reject naming both sides, a closed link and no entity`, () => {
            const sessions = new NetworkSessions();
            const server = sessions.serverWorld();
            const link = openRawLink(sessions, server.url);
            send(link);
            sessions.run(HANDSHAKE_MS);
            link.update();
            expect(receivedMessages(link)).toEqual([{kind: NetworkMessageKind.Reject, reason, detail}]);
            expect([link.state, link.closeReason]).toEqual([NetworkLinkState.Closed, NetworkCloseReason.ClosedByPeer]);
            expect([server.server.connectionCount, connectionIdsIn(server.world)]).toEqual([0, []]);
        });
    }

    const mismatches: readonly {readonly what: string, readonly positionStep: number, readonly setUpMismatched: (world: World) => void}[] = [
        {
            what: "replicates another component", positionStep: 0, setUpMismatched: world => {
                const registry = engineRegistry();
                registry.register(componentSchema(Health, "Health").integer("hitPoints").replicated().build());
                new SceneManager(world, registry);
            },
        },
        {what: "has another NetworkSettings.positionQuantizeStep", positionStep: POSITION_STEP, setUpMismatched: world => new SceneManager(world, engineRegistry())},
    ];
    for (const {what, positionStep, setUpMismatched} of mismatches) {
        test(`a client that ${what} is rejected with ReplicationMismatch, and one like the server joins`, () => {
            const sessions = new NetworkSessions();
            const server = sessions.serverWorld(), matching = sessions.clientWorld(), mismatched = sessions.clientWorld();
            for (const {world} of [server, matching]) {
                new SceneManager(world, engineRegistry());
                world.resources.getOrCreate(NetworkSettings).positionQuantizeStep = positionStep;
            }
            setUpMismatched(mismatched.world);
            matching.client.connect(server.url);
            mismatched.client.connect(server.url);
            sessions.run(HANDSHAKE_MS);
            expect(server.server.replicationLayout.hash).toBe(replicationLayoutOf(engineRegistry(), positionStep).hash);
            expect([matching.client.state, mismatched.client.state, mismatched.client.rejectReason]).toEqual([NetworkClientState.Connected, NetworkClientState.Disconnected, NetworkRejectReason.ReplicationMismatch]);
            expect(mismatched.client.closeDetail.startsWith(`the client's replicated schemas hash to ${replicationHashText(mismatched.client.replicationLayout.hash)}`)).toBe(true);
            expect(connectionIdsIn(server.world)).toEqual([matching.client.connectionId]);
        });
    }

    test("NetworkStats on the server counts joined connections, the mean round trip over them and the payload bytes in the last second", () => {
        const sessions = new NetworkSessions();
        const server = sessions.serverWorld(QUICK_TIMEOUT);
        const [first, second]: ClientSession[] = [sessions.clientWorld(QUICK_TIMEOUT), sessions.clientWorld(QUICK_TIMEOUT)];
        first.client.connect(server.url);
        second.client.connect(server.url);
        sessions.run(HANDSHAKE_MS);
        const stats = server.world.resources.get(NetworkStats);
        expect([stats.connectionCount, stats.roundTripMs, stats.bytesReceivedPerSecond]).toEqual([2, 0, 2 * HELLO_PAYLOAD_BYTES]);
        expect(stats.bytesSentPerSecond > 0 && stats.bytesSentPerSecond <= server.server.sentPayloadBytes).toBe(true);
        first.client.disconnect();
        sessions.run(HANDSHAKE_MS);
        expect([stats.connectionCount, server.server.receivedPayloadBytes]).toEqual([1, 2 * HELLO_PAYLOAD_BYTES]);
        sessions.run(STATS_WINDOW_PASSED_MS);
        expect([stats.bytesReceivedPerSecond, stats.bytesSentPerSecond > 0]).toEqual([0, true]);
    });

    test("a message other than Hello before the handshake, or a malformed one, closes the link with MalformedMessage", () => {
        const sessions = new NetworkSessions();
        const server = sessions.serverWorld();
        const early = openRawLink(sessions, server.url), garbled = openRawLink(sessions, server.url);
        sendMessage(early, {kind: NetworkMessageKind.LoadScene, scenePath: ""});
        garbled.send(new Uint8Array([UNKNOWN_MESSAGE_KIND]));
        sessions.run(HANDSHAKE_MS);
        expect([early.state, garbled.state, connectionIdsIn(server.world)]).toEqual([NetworkLinkState.Closed, NetworkLinkState.Closed, []]);
    });

    test("a joined peer that sends a malformed message is closed and its entity destroyed", () => {
        const sessions = new NetworkSessions();
        const server = sessions.serverWorld();
        const link = openRawLink(sessions, server.url);
        sendMessage(link, HELLO);
        sessions.run(HANDSHAKE_MS);
        expect(connectionIdsIn(server.world)).toEqual([FIRST_ID]);
        const joined = server.server.connections[0].link;
        link.send(new Uint8Array([UNKNOWN_MESSAGE_KIND]));
        sessions.run(HANDSHAKE_MS);
        expect([joined.closeReason, joined.closeDetail]).toEqual([NetworkCloseReason.MalformedMessage, `received a message of unknown kind ${UNKNOWN_MESSAGE_KIND}`]);
        expect([link.state, connectionIdsIn(server.world)]).toEqual([NetworkLinkState.Closed, []]);
    });

    test("a GameMessage to a server whose game takes none closes that connection", () => {
        const sessions = new NetworkSessions();
        const server = sessions.serverWorld();
        const link = openRawLink(sessions, server.url);
        sendMessage(link, HELLO);
        sendMessage(link, {kind: NetworkMessageKind.GameMessage, payload: new Uint8Array(0)});
        sessions.run(HANDSHAKE_MS);
        expect([link.state, link.closeReason, server.server.connectionCount]).toEqual([NetworkLinkState.Closed, NetworkCloseReason.ClosedByPeer, 0]);
    });

    test("a silent network times both sides out and drops their entities, and a link that never said Hello too", () => {
        const sessions = new NetworkSessions();
        const server = sessions.serverWorld(QUICK_TIMEOUT);
        const {client, world} = sessions.clientWorld(QUICK_TIMEOUT);
        client.connect(server.url);
        sessions.run(PAST_TIMEOUT_MS);
        expect([client.state, connectionIdsIn(server.world)]).toEqual([NetworkClientState.Connected, [FIRST_ID]]);
        openRawLink(sessions, server.url);
        expect(server.server.pendingCount).toBe(1);
        sessions.network.disconnectSilently();
        sessions.run(PAST_TIMEOUT_MS);
        expect([client.state, client.closeReason]).toEqual([NetworkClientState.Disconnected, NetworkCloseReason.TimedOut]);
        expect([connectionIdsIn(world), connectionIdsIn(server.world), server.server.pendingCount]).toEqual([[], [], 0]);
    });

    test("listening twice throws, and close closes every link and the listener", () => {
        const sessions = new NetworkSessions();
        const {world, server, url} = sessions.serverWorld();
        const {client} = sessions.clientWorld();
        client.connect(url);
        sessions.run(HANDSHAKE_MS);
        expect(() => server.listen(sessions.network.serverTransport, ANY_FREE_PORT, DEFAULT_NETWORK_LINK_SETTINGS, sessions.network.now)).toThrow("this NetworkServer already listens on port 1");
        server.close();
        sessions.run(HANDSHAKE_MS);
        expect([client.state, client.closeReason]).toEqual([NetworkClientState.Disconnected, NetworkCloseReason.ClosedByPeer]);
        expect([server.isListening, server.connectionCount, connectionIdsIn(world)]).toEqual([false, 0, []]);
    });
});
