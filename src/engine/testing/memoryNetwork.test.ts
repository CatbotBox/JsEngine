import {describe, expect, test} from "./harness";
import {MemoryNetwork, memoryNetworkUrl, PERFECT_MEMORY_NETWORK_CONDITIONS} from "./memoryNetwork";
import type {MemoryNetworkConditions} from "./memoryNetwork";
import {NetworkCloseReason} from "../network/networkCloseReason";
import type {NetworkTransportConnection, NetworkTransportHandlers, NetworkListener} from "../network/networkTransport";

const SEED = 20261130;
const OTHER_SEED = 7;
const ONE_WAY_LATENCY_MS = 50;
const JUST_BEFORE_MS = 1;
const LEGS_UNTIL_CLIENT_OPENS = 2;
const ANY_FREE_PORT = 0;
const UNUSED_PORT = 4242;
const JITTERED_MESSAGE_COUNT = 200;
const JITTER_MS = 30;
const SEND_SPACING_MS = 1;
const RETRANSMIT_DELAY_MS = 100;
const ALWAYS_RETRANSMITTED = 1;
const MESSAGES_BEHIND_RETRANSMIT = 3;
const LOSSY_FRACTION = 0.2;
const SETTLE_MS = 1000;
const IN_FLIGHT_MESSAGE_COUNT = 3;
const IN_FLIGHT_PAYLOAD = 1;
const LATER_CLIENT_PAYLOAD = 2;
const LATER_SERVER_PAYLOAD = 3;
const FIRST_PAYLOAD = 0;
const LOW_BYTE_INDEX = 0;
const HIGH_BYTE_INDEX = 1;
const BYTE_MASK = 0xFF;
const BITS_PER_BYTE = 8;

const LATENT: MemoryNetworkConditions = {...PERFECT_MEMORY_NETWORK_CONDITIONS, oneWayLatencyMs: ONE_WAY_LATENCY_MS};

class RecordedConnection implements NetworkTransportHandlers {
    public readonly events: string[] = [];
    public readonly payloads: number[] = [];
    public readonly receivedAtMs: number[] = [];
    public openedAtMs = Number.NaN;
    public closedAtMs = Number.NaN;
    public closeReason: NetworkCloseReason | undefined;
    public connection: NetworkTransportConnection | undefined;

    public constructor(private readonly now: () => number) {
    }

    public opened(): void {
        this.openedAtMs = this.now();
        this.events.push("opened");
    }

    public received(message: Uint8Array): void {
        const payload = message[LOW_BYTE_INDEX] | (message[HIGH_BYTE_INDEX] << BITS_PER_BYTE);
        this.payloads.push(payload);
        this.receivedAtMs.push(this.now());
        this.events.push(`received ${payload}`);
    }

    public closed(reason: NetworkCloseReason): void {
        this.closedAtMs = this.now();
        this.closeReason = reason;
        this.events.push(`closed ${reason}`);
    }
}

function payloadBytes(payload: number): Uint8Array {
    return new Uint8Array([payload & BYTE_MASK, payload >> BITS_PER_BYTE]);
}

function firstPayloads(count: number): number[] {
    return Array.from({length: count}, (_, index) => index);
}

interface ConnectedPair {
    readonly network: MemoryNetwork;
    readonly listener: NetworkListener;
    readonly client: RecordedConnection;
    readonly accepted: RecordedConnection[];
}

function connectedPair(seed: number, conditions: MemoryNetworkConditions): ConnectedPair {
    const network = new MemoryNetwork({seed, conditions});
    const accepted: RecordedConnection[] = [];
    const listener = network.serverTransport.listen(ANY_FREE_PORT, connection => {
        const recorded = new RecordedConnection(network.now);
        recorded.connection = connection;
        accepted.push(recorded);
        return recorded;
    });
    const client = new RecordedConnection(network.now);
    client.connection = network.clientTransport.connect(memoryNetworkUrl(listener.port), client);
    return {network, listener, client, accepted};
}

function openPair(seed: number, conditions: MemoryNetworkConditions): ConnectedPair {
    const pair = connectedPair(seed, conditions);
    pair.network.advance(SETTLE_MS);
    return pair;
}

function jitteredDeliveryTimes(seed: number): number[] {
    const {network, client, accepted} = openPair(seed, {...LATENT, jitterMs: JITTER_MS, lossFraction: LOSSY_FRACTION, retransmitDelayMs: RETRANSMIT_DELAY_MS});
    for (let index = 0; index < JITTERED_MESSAGE_COUNT; index++) {
        client.connection!.send(payloadBytes(index));
        network.advance(SEND_SPACING_MS);
    }
    network.advance(SETTLE_MS);
    return accepted[0].receivedAtMs;
}

describe("MemoryNetwork", () => {
    test("the server accepts after one one-way latency and the client opens after two", () => {
        const {network, client, accepted} = connectedPair(SEED, LATENT);
        network.advance(ONE_WAY_LATENCY_MS - JUST_BEFORE_MS);
        expect(accepted.length).toBe(0);
        network.advance(JUST_BEFORE_MS);
        expect(accepted.length).toBe(1);
        expect(accepted[0].openedAtMs).toBe(ONE_WAY_LATENCY_MS);
        network.advance(ONE_WAY_LATENCY_MS - JUST_BEFORE_MS);
        expect(client.events).toEqual([]);
        network.advance(JUST_BEFORE_MS);
        expect(client.events).toEqual(["opened"]);
        expect(client.openedAtMs).toBe(LEGS_UNTIL_CLIENT_OPENS * ONE_WAY_LATENCY_MS);
    });

    test("connecting to a port nothing listens on is refused after one one-way latency", () => {
        const network = new MemoryNetwork({seed: SEED, conditions: LATENT});
        const client = new RecordedConnection(network.now);
        network.clientTransport.connect(memoryNetworkUrl(UNUSED_PORT), client);
        network.advance(SETTLE_MS);
        expect(client.events).toEqual([`closed ${NetworkCloseReason.Refused}`]);
        expect(client.closedAtMs).toBe(ONE_WAY_LATENCY_MS);
    });

    test("the client cannot send before it opened", () => {
        const {client} = connectedPair(SEED, LATENT);
        expect(() => client.connection!.send(payloadBytes(FIRST_PAYLOAD))).toThrow("before it opened");
    });

    test("messages under seeded jitter arrive in send order, each no earlier than its latency", () => {
        const {network, client, accepted} = openPair(SEED, {...LATENT, jitterMs: JITTER_MS});
        const sentAtMs: number[] = [];
        for (let index = 0; index < JITTERED_MESSAGE_COUNT; index++) {
            sentAtMs.push(network.now());
            client.connection!.send(payloadBytes(index));
            network.advance(SEND_SPACING_MS);
        }
        network.advance(SETTLE_MS);
        const server = accepted[0];
        expect(server.payloads).toEqual(firstPayloads(JITTERED_MESSAGE_COUNT));
        expect(server.receivedAtMs.every((atMs, index) => atMs >= sentAtMs[index] + ONE_WAY_LATENCY_MS)).toBe(true);
        expect(server.receivedAtMs.every((atMs, index) => index === 0 || atMs >= server.receivedAtMs[index - 1])).toBe(true);
        expect(server.receivedAtMs.some((atMs, index) => atMs > sentAtMs[index] + ONE_WAY_LATENCY_MS)).toBe(true);
    });

    test("a retransmitted message arrives retransmitDelayMs late and later messages wait behind it, none lost", () => {
        const {network, client, accepted} = openPair(SEED, LATENT);
        const firstSentAtMs = network.now();
        network.conditions = {...LATENT, lossFraction: ALWAYS_RETRANSMITTED, retransmitDelayMs: RETRANSMIT_DELAY_MS};
        client.connection!.send(payloadBytes(FIRST_PAYLOAD));
        network.conditions = LATENT;
        for (let index = 1; index <= MESSAGES_BEHIND_RETRANSMIT; index++) {
            network.advance(SEND_SPACING_MS);
            client.connection!.send(payloadBytes(index));
        }
        network.advance(SETTLE_MS);
        const server = accepted[0];
        const expectedAtMs = firstSentAtMs + ONE_WAY_LATENCY_MS + RETRANSMIT_DELAY_MS;
        expect(server.payloads).toEqual(firstPayloads(MESSAGES_BEHIND_RETRANSMIT + 1));
        expect(server.receivedAtMs).toEqual(server.payloads.map(() => expectedAtMs));
    });

    test("the same seed gives the same delivery times and another seed different ones", () => {
        const first = jitteredDeliveryTimes(SEED);
        expect(first.length).toBe(JITTERED_MESSAGE_COUNT);
        expect(jitteredDeliveryTimes(SEED)).toEqual(first);
        expect(jitteredDeliveryTimes(OTHER_SEED)).not.toEqual(first);
    });

    test("a peer close arrives after the messages sent before it and raises nothing on the closing side", () => {
        const {network, client, accepted} = openPair(SEED, {...LATENT, jitterMs: JITTER_MS});
        const server = accepted[0];
        for (let index = 0; index < IN_FLIGHT_MESSAGE_COUNT; index++) server.connection!.send(payloadBytes(index));
        server.connection!.close();
        network.advance(SETTLE_MS);
        expect(client.events).toEqual(["opened", ...firstPayloads(IN_FLIGHT_MESSAGE_COUNT).map(payload => `received ${payload}`), `closed ${NetworkCloseReason.ClosedByPeer}`]);
        expect(server.events).toEqual(["opened"]);
    });

    test("disconnectSilently discards in-flight and later messages without raising close events", () => {
        const {network, client, accepted} = openPair(SEED, LATENT);
        const server = accepted[0];
        client.connection!.send(payloadBytes(IN_FLIGHT_PAYLOAD));
        network.disconnectSilently();
        client.connection!.send(payloadBytes(LATER_CLIENT_PAYLOAD));
        server.connection!.send(payloadBytes(LATER_SERVER_PAYLOAD));
        network.advance(SETTLE_MS);
        expect(server.events).toEqual(["opened"]);
        expect(client.events).toEqual(["opened"]);
    });

    test("closing the listener closes the connections it accepted, telling both sides, and refuses new ones", () => {
        const {network, listener, client, accepted} = openPair(SEED, LATENT);
        const secondClient = new RecordedConnection(network.now);
        network.clientTransport.connect(memoryNetworkUrl(listener.port), secondClient);
        network.advance(SETTLE_MS);
        listener.close();
        const lateClient = new RecordedConnection(network.now);
        network.clientTransport.connect(memoryNetworkUrl(listener.port), lateClient);
        network.advance(SETTLE_MS);
        expect(client.events).toEqual(["opened", `closed ${NetworkCloseReason.ClosedByPeer}`]);
        expect(secondClient.events).toEqual(["opened", `closed ${NetworkCloseReason.ClosedByPeer}`]);
        expect(lateClient.events).toEqual([`closed ${NetworkCloseReason.Refused}`]);
        expect(accepted.map(connection => connection.events)).toEqual([
            ["opened", `closed ${NetworkCloseReason.ClosedLocally}`],
            ["opened", `closed ${NetworkCloseReason.ClosedLocally}`],
        ]);
    });

    test("port 0 picks distinct free ports and listening twice on one port throws", () => {
        const network = new MemoryNetwork({seed: SEED});
        const accept = () => new RecordedConnection(network.now);
        const first = network.serverTransport.listen(ANY_FREE_PORT, accept);
        const second = network.serverTransport.listen(ANY_FREE_PORT, accept);
        expect(first.port).not.toBe(second.port);
        expect(() => network.serverTransport.listen(first.port, accept)).toThrow("already has a listener");
    });
});
