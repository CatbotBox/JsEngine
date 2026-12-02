import {describe, expect, test} from "../testing/harness";
import {MemoryNetwork, memoryNetworkUrl, PERFECT_MEMORY_NETWORK_CONDITIONS} from "../testing/memoryNetwork";
import type {MemoryNetworkConditions} from "../testing/memoryNetwork";
import {NetworkCloseReason} from "./networkCloseReason";
import {DEFAULT_NETWORK_LINK_SETTINGS, NetworkLink, NetworkLinkState} from "./networkLink";
import type {NetworkLinkSettings} from "./networkLink";
import type {NetworkTransportConnection} from "./networkTransport";

const SEED = 20261130;
const ANY_FREE_PORT = 0;
const ONE_WAY_LATENCY_MS = 25;
const ROUND_TRIP_LEGS = 2;
const PING_INTERVAL_MS = 10;
const TIMEOUT_MS = 1000;
const STEP_MS = 10;
const SETTLE_MS = 200;
const RTT_DIGITS = 9;
const SMALL_CAP_BYTES = 64;
const FRAME_KIND_BYTES = 1;
const UNKNOWN_FRAME_KIND = 7;
const PING_FRAME_KIND = 1;
const PONG_FRAME_KIND = 2;
const SHORT_TIMESTAMP_BYTES = 3;
const SLOW_ONE_WAY_LATENCY_MS = 2000;
const TIMESTAMP_FRAME_BYTES = 9;
const CLIENT_PAYLOADS: readonly (readonly number[])[] = [[1, 2, 3], [], [255, 0, 128]];
const SERVER_PAYLOADS: readonly (readonly number[])[] = [[9], [8, 7, 6, 5]];
const PAYLOADS_BEFORE_CLOSE: readonly (readonly number[])[] = [[0], [1]];
const PAYLOAD_AFTER_CLOSE: readonly number[] = [0, 1];

const LATENT: MemoryNetworkConditions = {...PERFECT_MEMORY_NETWORK_CONDITIONS, oneWayLatencyMs: ONE_WAY_LATENCY_MS};
const FAST_PINGS: NetworkLinkSettings = {...DEFAULT_NETWORK_LINK_SETTINGS, pingIntervalMs: PING_INTERVAL_MS, timeoutMs: TIMEOUT_MS};
const SMALL_CAP: NetworkLinkSettings = {...FAST_PINGS, maxMessageBytes: SMALL_CAP_BYTES};

interface LinkedPair {
    readonly network: MemoryNetwork;
    readonly client: NetworkLink;
    readonly servers: NetworkLink[];
    readonly serverConnections: NetworkTransportConnection[];
}

function linkedPair(conditions: MemoryNetworkConditions, settings: NetworkLinkSettings): LinkedPair {
    const network = new MemoryNetwork({seed: SEED, conditions});
    const servers: NetworkLink[] = [];
    const serverConnections: NetworkTransportConnection[] = [];
    const listener = network.serverTransport.listen(ANY_FREE_PORT, connection => {
        const link = new NetworkLink(network.now, settings);
        link.accept(connection);
        servers.push(link);
        serverConnections.push(connection);
        return link;
    });
    const client = new NetworkLink(network.now, settings);
    client.connect(network.clientTransport, memoryNetworkUrl(listener.port));
    return {network, client, servers, serverConnections};
}

function openPair(conditions: MemoryNetworkConditions, settings: NetworkLinkSettings): LinkedPair {
    const pair = linkedPair(conditions, settings);
    pair.network.advance(ROUND_TRIP_LEGS * conditions.oneWayLatencyMs);
    expect(pair.client.state).toBe(NetworkLinkState.Open);
    return pair;
}

function run(pair: LinkedPair, ms: number): void {
    for (let elapsedMs = 0; elapsedMs < ms; elapsedMs += STEP_MS) {
        pair.network.advance(STEP_MS);
        pair.client.update();
        for (const server of pair.servers) server.update();
    }
}

function drained(link: NetworkLink): number[][] {
    const payloads: number[][] = [];
    for (let payload = link.receive(); payload !== undefined; payload = link.receive()) payloads.push(Array.from(payload));
    return payloads;
}

function closedByPeerFrame(frame: Uint8Array): NetworkLink {
    const pair = openPair(LATENT, SMALL_CAP);
    pair.serverConnections[0].send(frame);
    pair.network.advance(SETTLE_MS);
    return pair.client;
}

describe("NetworkLink", () => {
    test("moves from Connecting to Open when the transport opens", () => {
        const {network, client, servers} = linkedPair(LATENT, FAST_PINGS);
        expect(client.state).toBe(NetworkLinkState.Connecting);
        network.advance(ONE_WAY_LATENCY_MS);
        expect(servers[0].state).toBe(NetworkLinkState.Open);
        expect(client.state).toBe(NetworkLinkState.Connecting);
        network.advance(ONE_WAY_LATENCY_MS);
        expect(client.state).toBe(NetworkLinkState.Open);
        expect(client.closeReason).toBeUndefined();
    });

    test("delivers payloads both ways with identical bytes in send order", () => {
        const pair = openPair(LATENT, FAST_PINGS);
        const server = pair.servers[0];
        for (const payload of CLIENT_PAYLOADS) pair.client.send(new Uint8Array(payload));
        for (const payload of SERVER_PAYLOADS) server.send(new Uint8Array(payload));
        run(pair, SETTLE_MS);
        expect(drained(server)).toEqual(CLIENT_PAYLOADS);
        expect(drained(pair.client)).toEqual(SERVER_PAYLOADS);
    });

    test("measures the round trip as twice the one-way latency without jitter", () => {
        const pair = openPair(LATENT, FAST_PINGS);
        expect(Number.isNaN(pair.client.roundTripMs)).toBe(true);
        run(pair, SETTLE_MS);
        expect(pair.client.roundTripMs).toBeCloseTo(ROUND_TRIP_LEGS * ONE_WAY_LATENCY_MS, RTT_DIGITS);
        expect(pair.servers[0].roundTripMs).toBeCloseTo(ROUND_TRIP_LEGS * ONE_WAY_LATENCY_MS, RTT_DIGITS);
    });

    test("times out after a silent disconnect only once timeoutMs passed without anything received", () => {
        const pair = openPair(LATENT, FAST_PINGS);
        run(pair, SETTLE_MS);
        pair.network.disconnectSilently();
        run(pair, TIMEOUT_MS - STEP_MS);
        expect(pair.client.state).toBe(NetworkLinkState.Open);
        expect(pair.servers[0].state).toBe(NetworkLinkState.Open);
        run(pair, ROUND_TRIP_LEGS * STEP_MS);
        expect(pair.client.closeReason).toBe(NetworkCloseReason.TimedOut);
        expect(pair.servers[0].closeReason).toBe(NetworkCloseReason.TimedOut);
        expect(pair.client.state).toBe(NetworkLinkState.Closed);
    });

    test("times out while Connecting when the connection takes longer than timeoutMs to open", () => {
        const pair = linkedPair({...LATENT, oneWayLatencyMs: SLOW_ONE_WAY_LATENCY_MS}, FAST_PINGS);
        run(pair, TIMEOUT_MS);
        expect(pair.client.state).toBe(NetworkLinkState.Connecting);
        run(pair, STEP_MS);
        expect(pair.client.closeReason).toBe(NetworkCloseReason.TimedOut);
        run(pair, ROUND_TRIP_LEGS * SLOW_ONE_WAY_LATENCY_MS);
        expect(pair.client.state).toBe(NetworkLinkState.Closed);
        expect(pair.client.closeReason).toBe(NetworkCloseReason.TimedOut);
    });

    test("send throws while not Open and when the frame would exceed maxMessageBytes", () => {
        const pair = linkedPair(LATENT, SMALL_CAP);
        expect(() => pair.client.send(new Uint8Array(1))).toThrow(NetworkLinkState.Connecting);
        pair.network.advance(ROUND_TRIP_LEGS * ONE_WAY_LATENCY_MS);
        pair.client.send(new Uint8Array(SMALL_CAP_BYTES - FRAME_KIND_BYTES));
        expect(() => pair.client.send(new Uint8Array(SMALL_CAP_BYTES))).toThrow(`${SMALL_CAP_BYTES + FRAME_KIND_BYTES}-byte frame, above the ${SMALL_CAP_BYTES}-byte`);
        pair.client.close();
        expect(() => pair.client.send(new Uint8Array(1))).toThrow(NetworkLinkState.Closed);
    });

    test("a peer frame above maxMessageBytes closes the link with MessageTooLarge", () => {
        const client = closedByPeerFrame(new Uint8Array(SMALL_CAP_BYTES + 1));
        expect(client.closeReason).toBe(NetworkCloseReason.MessageTooLarge);
    });

    test("an empty frame, an unknown kind or a ping or pong of the wrong length closes the link with MalformedMessage", () => {
        const empty = closedByPeerFrame(new Uint8Array(0));
        expect(empty.closeReason).toBe(NetworkCloseReason.MalformedMessage);
        expect(empty.closeDetail).toBe("received an empty frame");
        const unknown = closedByPeerFrame(new Uint8Array([UNKNOWN_FRAME_KIND]));
        expect(unknown.closeReason).toBe(NetworkCloseReason.MalformedMessage);
        expect(unknown.closeDetail).toBe(`received a frame of unknown kind ${UNKNOWN_FRAME_KIND}`);
        const shortPing = closedByPeerFrame(new Uint8Array(SHORT_TIMESTAMP_BYTES).fill(PING_FRAME_KIND, 0, FRAME_KIND_BYTES));
        expect(shortPing.closeReason).toBe(NetworkCloseReason.MalformedMessage);
        expect(shortPing.closeDetail).toBe(`received a ${SHORT_TIMESTAMP_BYTES}-byte ping frame, expected ${TIMESTAMP_FRAME_BYTES} bytes`);
        const shortPong = closedByPeerFrame(new Uint8Array(SHORT_TIMESTAMP_BYTES).fill(PONG_FRAME_KIND, 0, FRAME_KIND_BYTES));
        expect(shortPong.closeReason).toBe(NetworkCloseReason.MalformedMessage);
    });

    test("a peer close ends the link with ClosedByPeer and the closing side with ClosedLocally", () => {
        const pair = openPair(LATENT, FAST_PINGS);
        pair.servers[0].close();
        expect(pair.servers[0].closeReason).toBe(NetworkCloseReason.ClosedLocally);
        run(pair, SETTLE_MS);
        expect(pair.client.state).toBe(NetworkLinkState.Closed);
        expect(pair.client.closeReason).toBe(NetworkCloseReason.ClosedByPeer);
    });

    test("receive still drains what arrived before the link closed, and nothing after a local close", () => {
        const pair = openPair(LATENT, FAST_PINGS);
        const server = pair.servers[0];
        for (const payload of PAYLOADS_BEFORE_CLOSE) server.send(new Uint8Array(payload));
        server.close();
        run(pair, SETTLE_MS);
        expect(pair.client.closeReason).toBe(NetworkCloseReason.ClosedByPeer);
        expect(drained(pair.client)).toEqual(PAYLOADS_BEFORE_CLOSE);
        expect(pair.client.receive()).toBeUndefined();

        const late = openPair(LATENT, FAST_PINGS);
        late.client.close();
        late.serverConnections[0].send(new Uint8Array(PAYLOAD_AFTER_CLOSE));
        run(late, SETTLE_MS);
        expect(late.client.receive()).toBeUndefined();
        expect(late.client.closeReason).toBe(NetworkCloseReason.ClosedLocally);
    });
});
