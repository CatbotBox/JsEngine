import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import {NetworkCloseReason} from "../../engine/network/networkCloseReason";
import {PERFECT_NETWORK_CONDITIONS} from "../../engine/network/networkConditions";
import type {NetworkConditions} from "../../engine/network/networkConditions";
import type {NetworkListener, NetworkTransportConnection, NetworkTransportHandlers} from "../../engine/network/networkTransport";
import {MESSAGE_PORT_SERVER_URL, MessagePortClientTransport} from "./messagePortClientTransport";
import {MessagePortServerTransport} from "./messagePortServerTransport";

const ANY_PORT = 0;
const WAIT_TIMEOUT_MS = 3_000;
const POLL_INTERVAL_MS = 1;
const LATENCY_MS = 40;
const JITTER_MS = 25;
const RETRANSMIT_DELAY_MS = 60;
const SETTLE_MS = 30;
const QUICK_DELIVERY_MS = 25;
const ORDERED_MESSAGES = 30;
const NO_JITTER_DRAW = 0;
const FULL_JITTER_DRAW = 0.999999;
const LOST_DRAW = 0;
const DELIVERED_DRAW = 0.99;
const HALF_LOSS = 0.5;
const CLOCK_SLACK_MS = 1;
const FIRST_VALUE = 7;
const OVERWRITTEN_VALUE = 9;

interface Recorded {
    readonly handlers: NetworkTransportHandlers;
    readonly received: number[];
    readonly receivedAtMs: number[];
    opened: boolean;
    closeReason: NetworkCloseReason | undefined;
    closeDetail: string;
}

class ScriptedRandom {
    public draws: number[] = [];

    public next(): number {
        return this.draws.shift() ?? DELIVERED_DRAW;
    }
}

const disposables: (() => void)[] = [];

afterEach(() => {
    for (const dispose of disposables.splice(0)) dispose();
});

function recorder(): Recorded {
    const recorded: Recorded = {
        received: [],
        receivedAtMs: [],
        opened: false,
        closeReason: undefined,
        closeDetail: "",
        handlers: {
            opened: () => {
                recorded.opened = true;
            },
            received: message => {
                recorded.received.push(message[0]);
                recorded.receivedAtMs.push(performance.now());
            },
            closed: (reason, detail) => {
                recorded.closeReason = reason;
                recorded.closeDetail = detail;
            },
        },
    };
    return recorded;
}

async function until(condition: () => boolean, what: string): Promise<void> {
    const startedMs = performance.now();
    while (!condition()) {
        if (performance.now() - startedMs > WAIT_TIMEOUT_MS) throw new Error(`timed out waiting for ${what}`);
        await new Promise(done => setTimeout(done, POLL_INTERVAL_MS));
    }
}

function sleep(ms: number): Promise<void> {
    return new Promise(done => setTimeout(done, ms));
}

interface AcceptedConnection {
    readonly connection: NetworkTransportConnection;
    readonly recorded: Recorded;
}

interface Rig {
    readonly client: MessagePortClientTransport;
    readonly server: MessagePortServerTransport;
    readonly random: ScriptedRandom;
    readonly accepted: AcceptedConnection[];
    listener: NetworkListener | undefined;
}

interface ConnectedPair {
    readonly client: NetworkTransportConnection;
    readonly clientEvents: Recorded;
    readonly server: NetworkTransportConnection;
    readonly serverEvents: Recorded;
}

function rig(conditions: NetworkConditions = PERFECT_NETWORK_CONDITIONS): Rig {
    const channel = new MessageChannel();
    const random = new ScriptedRandom();
    const server = new MessagePortServerTransport();
    server.addPort(channel.port1);
    const client = new MessagePortClientTransport(channel.port2, {conditions, random});
    const built: Rig = {client, server, random, accepted: [], listener: undefined};
    disposables.push(() => {
        built.listener?.close();
        client.dispose();
        channel.port1.close();
        channel.port2.close();
    });
    return built;
}

function listen(built: Rig): void {
    built.listener = built.server.listen(ANY_PORT, connection => {
        const recorded = recorder();
        built.accepted.push({connection, recorded});
        return recorded.handlers;
    });
}

async function connected(built: Rig): Promise<ConnectedPair> {
    const clientEvents = recorder();
    const acceptedBefore = built.accepted.length;
    const client = built.client.connect(MESSAGE_PORT_SERVER_URL, clientEvents.handlers);
    await until(() => clientEvents.opened && built.accepted.length > acceptedBefore, "the connection to open");
    const accepted = built.accepted[built.accepted.length - 1];
    expect(accepted.recorded.opened).toBe(true);
    return {client, clientEvents, server: accepted.connection, serverEvents: accepted.recorded};
}

function byte(value: number): Uint8Array {
    return new Uint8Array([value]);
}

describe("MessagePortClientTransport and MessagePortServerTransport", () => {
    test("a client connects over its port and messages arrive once and in order both ways", async () => {
        const built = rig();
        listen(built);
        const {client, clientEvents, server, serverEvents} = await connected(built);
        for (let value = 0; value < ORDERED_MESSAGES; value++) {
            client.send(byte(value));
            server.send(byte(value));
        }
        await until(() => serverEvents.received.length === ORDERED_MESSAGES && clientEvents.received.length === ORDERED_MESSAGES, "every message");
        const expected = Array.from({length: ORDERED_MESSAGES}, (_, value) => value);
        expect(serverEvents.received).toEqual(expected);
        expect(clientEvents.received).toEqual(expected);
    });

    test("the sender keeps its buffer: the transport sends a copy", async () => {
        const built = rig();
        listen(built);
        const {client, serverEvents} = await connected(built);
        const message = byte(FIRST_VALUE);
        client.send(message);
        message[0] = OVERWRITTEN_VALUE;
        await until(() => serverEvents.received.length === 1, "the message");
        expect(serverEvents.received).toEqual([FIRST_VALUE]);
        expect(message.byteLength).toBe(1);
    });

    test("one-way latency delays messages in both directions", async () => {
        const built = rig();
        listen(built);
        const {client, clientEvents, server, serverEvents} = await connected(built);
        built.client.conditions = {...PERFECT_NETWORK_CONDITIONS, oneWayLatencyMs: LATENCY_MS};
        const sentMs = performance.now();
        client.send(byte(1));
        server.send(byte(2));
        await until(() => serverEvents.received.length === 1 && clientEvents.received.length === 1, "both messages");
        expect(serverEvents.receivedAtMs[0] - sentMs).toBeGreaterThan(LATENCY_MS - CLOCK_SLACK_MS);
        expect(clientEvents.receivedAtMs[0] - sentMs).toBeGreaterThan(LATENCY_MS - CLOCK_SLACK_MS);
    });

    test("jitter adds up to its range to a message and never lets a later one overtake it", async () => {
        const built = rig();
        listen(built);
        const {client, serverEvents} = await connected(built);
        built.client.conditions = {...PERFECT_NETWORK_CONDITIONS, oneWayLatencyMs: LATENCY_MS, jitterMs: JITTER_MS};
        built.random.draws = [FULL_JITTER_DRAW, DELIVERED_DRAW, NO_JITTER_DRAW, DELIVERED_DRAW];
        const sentMs = performance.now();
        client.send(byte(1));
        client.send(byte(2));
        await until(() => serverEvents.received.length === 2, "both messages");
        expect(serverEvents.received).toEqual([1, 2]);
        expect(serverEvents.receivedAtMs[0] - sentMs).toBeGreaterThan(LATENCY_MS + JITTER_MS - CLOCK_SLACK_MS);
        expect(serverEvents.receivedAtMs[1] >= serverEvents.receivedAtMs[0]).toBe(true);
    });

    test("a lost message arrives after the retransmit delay and holds back everything sent after it", async () => {
        const built = rig();
        listen(built);
        const {client, serverEvents} = await connected(built);
        built.client.conditions = {oneWayLatencyMs: 0, jitterMs: 0, lossFraction: HALF_LOSS, retransmitDelayMs: RETRANSMIT_DELAY_MS};
        built.random.draws = [NO_JITTER_DRAW, LOST_DRAW, NO_JITTER_DRAW, DELIVERED_DRAW];
        const sentMs = performance.now();
        client.send(byte(1));
        client.send(byte(2));
        await until(() => serverEvents.received.length === 2, "both messages");
        expect(serverEvents.received).toEqual([1, 2]);
        expect(serverEvents.receivedAtMs[0] - sentMs).toBeGreaterThan(RETRANSMIT_DELAY_MS - CLOCK_SLACK_MS);
        expect(serverEvents.receivedAtMs[1] - sentMs).toBeGreaterThan(RETRANSMIT_DELAY_MS - CLOCK_SLACK_MS);
    });

    test("changed conditions apply to the next message while queued ones keep their order", async () => {
        const built = rig();
        listen(built);
        const {client, serverEvents} = await connected(built);
        built.client.conditions = {...PERFECT_NETWORK_CONDITIONS, oneWayLatencyMs: RETRANSMIT_DELAY_MS};
        const sentMs = performance.now();
        client.send(byte(1));
        built.client.conditions = PERFECT_NETWORK_CONDITIONS;
        client.send(byte(2));
        await until(() => serverEvents.received.length === 2, "the queued messages");
        expect(serverEvents.received).toEqual([1, 2]);
        expect(serverEvents.receivedAtMs[1] - sentMs).toBeGreaterThan(RETRANSMIT_DELAY_MS - CLOCK_SLACK_MS);
        const laterMs = performance.now();
        client.send(byte(3));
        await until(() => serverEvents.received.length === 3, "the message sent under the new conditions");
        expect(serverEvents.receivedAtMs[2] - laterMs).toBeLessThan(QUICK_DELIVERY_MS);
    });

    test("closing either end tells the other end the peer closed", async () => {
        const built = rig();
        listen(built);
        const first = await connected(built);
        first.client.close();
        await until(() => first.serverEvents.closeReason !== undefined, "the server to see the close");
        expect(first.serverEvents.closeReason).toBe(NetworkCloseReason.ClosedByPeer);
        expect(first.clientEvents.closeReason).toBeUndefined();
        const second = await connected(built);
        second.server.close();
        await until(() => second.clientEvents.closeReason !== undefined, "the client to see the close");
        expect(second.clientEvents.closeReason).toBe(NetworkCloseReason.ClosedByPeer);
        expect(second.serverEvents.closeReason).toBeUndefined();
    });

    test("closing the listener closes its connections locally and the client sees the peer close", async () => {
        const built = rig();
        listen(built);
        const {clientEvents, serverEvents} = await connected(built);
        built.listener!.close();
        expect(serverEvents.closeReason).toBe(NetworkCloseReason.ClosedLocally);
        expect(built.server.isListening).toBe(false);
        await until(() => clientEvents.closeReason !== undefined, "the client to see the close");
        expect(clientEvents.closeReason).toBe(NetworkCloseReason.ClosedByPeer);
    });

    test("connecting while nothing listens is refused", async () => {
        const built = rig();
        const events = recorder();
        built.client.connect(MESSAGE_PORT_SERVER_URL, events.handlers);
        await until(() => events.closeReason !== undefined, "the refusal");
        expect(events.closeReason).toBe(NetworkCloseReason.Refused);
        expect(events.opened).toBe(false);
    });

    test("a URL other than the message-port server is refused at once", () => {
        const built = rig();
        listen(built);
        const events = recorder();
        built.client.connect("ws://localhost:7777", events.handlers);
        expect(events.closeReason).toBe(NetworkCloseReason.Refused);
        expect(events.closeDetail.includes(MESSAGE_PORT_SERVER_URL)).toBe(true);
    });

    test("one port carries one connection at a time and reconnects after a close", async () => {
        const built = rig();
        listen(built);
        const {client} = await connected(built);
        expect(() => built.client.connect(MESSAGE_PORT_SERVER_URL, recorder().handlers)).toThrow("one connection at a time");
        client.close();
        await sleep(SETTLE_MS);
        await connected(built);
        expect(built.accepted.length).toBe(2);
    });

    test("listening twice without closing throws", () => {
        const built = rig();
        listen(built);
        expect(() => built.server.listen(ANY_PORT, () => recorder().handlers)).toThrow("already listens");
    });
});
