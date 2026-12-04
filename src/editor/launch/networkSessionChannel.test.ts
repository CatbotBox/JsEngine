import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import {App, createSystems, NetworkRoles} from "../../engine/core";
import type {World} from "../../engine/core";
import {NetworkClient, NetworkClientState} from "../../engine/network/networkClient";
import {NetworkCloseReason} from "../../engine/network/networkCloseReason";
import {PERFECT_NETWORK_CONDITIONS} from "../../engine/network/networkConditions";
import {NETWORK_SYSTEMS} from "../../engine/network/networkSystems";
import type {NetworkClientTransport} from "../../engine/network/networkTransport";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {MESSAGE_PORT_SERVER_URL} from "../../hosts/web/messagePortClientTransport";
import {EditorNetworkServer, editorNetworkStatsOf} from "../world/editorNetworkServer";
import {NetworkSessionChannel} from "./networkSessionChannel";
import type {NetworkSessionScope} from "./networkSessionChannel";
import {
    acceptNetworkPortMessage,
    isNetworkSessionMessage,
    joinNetworkSessionMessage,
    NETWORK_SESSION_MESSAGE_TYPE,
    networkConditionsMessage,
} from "../model/networkSessionProtocol";

type MessageListener = (event: {readonly data: unknown}) => void;

const WAIT_TIMEOUT_MS = 3_000;
const POLL_INTERVAL_MS = 1;
const SLOW_CONDITIONS = {oneWayLatencyMs: 30, jitterMs: 5, lossFraction: 0.1, retransmitDelayMs: 120};
const LOSS_ABOVE_ONE = 2;
const NEGATIVE_LATENCY_MS = -1;

class FakeScope implements NetworkSessionScope {
    private readonly listeners: MessageListener[] = [];

    public addEventListener(_type: "message", listener: MessageListener): void {
        this.listeners.push(listener);
    }

    public post(data: unknown): void {
        for (const listener of this.listeners) listener({data});
    }
}

const REFUSING_TRANSPORT: NetworkClientTransport = {
    connect: () => {
        throw new Error("the hosting world's own client never connects");
    },
};

const disposables: (() => void)[] = [];

afterEach(() => {
    for (const dispose of disposables.splice(0)) dispose();
});

function channelForTest(): MessageChannel {
    const channel = new MessageChannel();
    disposables.push(() => {
        channel.port1.close();
        channel.port2.close();
    });
    return channel;
}

async function untilStepped(worlds: readonly World[], condition: () => boolean, what: string): Promise<void> {
    const startedMs = performance.now();
    for (;;) {
        for (const world of worlds) world.step();
        if (condition()) return;
        if (performance.now() - startedMs > WAIT_TIMEOUT_MS) throw new Error(`timed out waiting for ${what}`);
        await new Promise(done => setTimeout(done, POLL_INTERVAL_MS));
    }
}

describe("network session messages", () => {
    test("join, accept and conditions validate their port and conditions", () => {
        const {port1} = channelForTest();
        expect(isNetworkSessionMessage(joinNetworkSessionMessage(port1, SLOW_CONDITIONS))).toBe(true);
        expect(isNetworkSessionMessage(acceptNetworkPortMessage(port1))).toBe(true);
        expect(isNetworkSessionMessage(networkConditionsMessage(PERFECT_NETWORK_CONDITIONS))).toBe(true);
        expect(isNetworkSessionMessage({type: NETWORK_SESSION_MESSAGE_TYPE, kind: "join", port: port1})).toBe(false);
        expect(isNetworkSessionMessage({type: NETWORK_SESSION_MESSAGE_TYPE, kind: "accept", port: {}})).toBe(false);
        expect(isNetworkSessionMessage(networkConditionsMessage({...PERFECT_NETWORK_CONDITIONS, lossFraction: LOSS_ABOVE_ONE}))).toBe(false);
        expect(isNetworkSessionMessage(networkConditionsMessage({...PERFECT_NETWORK_CONDITIONS, oneWayLatencyMs: NEGATIVE_LATENCY_MS}))).toBe(false);
        expect(isNetworkSessionMessage({type: NETWORK_SESSION_MESSAGE_TYPE, kind: "leave"})).toBe(false);
        expect(isNetworkSessionMessage({type: "jsengine-editor", kind: "conditions", conditions: PERFECT_NETWORK_CONDITIONS})).toBe(false);
    });

    test("a worker joins once, keeps the first port and takes condition changes", () => {
        const scope = new FakeScope();
        const channel = new NetworkSessionChannel(scope);
        expect(channel.client).toBeUndefined();
        scope.post(networkConditionsMessage(SLOW_CONDITIONS));
        expect(channel.client).toBeUndefined();
        const first = channelForTest(), second = channelForTest();
        scope.post(joinNetworkSessionMessage(first.port1, PERFECT_NETWORK_CONDITIONS));
        const joined = channel.client;
        disposables.push(() => joined?.dispose());
        scope.post(joinNetworkSessionMessage(second.port1, SLOW_CONDITIONS));
        expect(channel.client).toBe(joined);
        expect(joined?.conditions).toEqual(PERFECT_NETWORK_CONDITIONS);
        scope.post(networkConditionsMessage(SLOW_CONDITIONS));
        expect(joined?.conditions).toEqual(SLOW_CONDITIONS);
        scope.post({type: NETWORK_SESSION_MESSAGE_TYPE, kind: "conditions", conditions: {...SLOW_CONDITIONS, jitterMs: NEGATIVE_LATENCY_MS}});
        expect(joined?.conditions).toEqual(SLOW_CONDITIONS);
    });

    test("a client world joins the hosting world over the ports the page wired, and closing the host disconnects it", async () => {
        const ports = channelForTest();
        const serverScope = new FakeScope(), clientScope = new FakeScope();
        const serverChannel = new NetworkSessionChannel(serverScope), clientChannel = new NetworkSessionChannel(clientScope);
        serverScope.post(acceptNetworkPortMessage(ports.port1));
        clientScope.post(joinNetworkSessionMessage(ports.port2, PERFECT_NETWORK_CONDITIONS));
        const joined = clientChannel.client!;
        disposables.push(() => joined.dispose());
        const app = new App({platform: new MemoryPlatform()});
        const serverWorld = app.createWorld();
        createSystems(serverWorld, NETWORK_SYSTEMS);
        serverWorld.resources.insert(new NetworkClient(REFUSING_TRANSPORT, () => serverWorld.platform.now()));
        const host = new EditorNetworkServer(serverWorld, serverChannel.server);
        expect(host.listen()).toBe(true);
        const clientWorld = app.createWorld();
        createSystems(clientWorld, NETWORK_SYSTEMS, NetworkRoles.Client);
        const client = clientWorld.resources.insert(new NetworkClient(joined, () => clientWorld.platform.now()));
        client.connect(MESSAGE_PORT_SERVER_URL);
        const worlds = [serverWorld, clientWorld];
        await untilStepped(worlds, () => client.state === NetworkClientState.Connected && editorNetworkStatsOf(serverWorld)?.connectionCount === 1, "the client to join");
        expect(editorNetworkStatsOf(clientWorld)?.connectionCount).toBe(1);
        host.close();
        await untilStepped(worlds, () => client.state === NetworkClientState.Disconnected, "the client to notice the host closed");
        expect(client.closeReason).toBe(NetworkCloseReason.ClosedByPeer);
        expect(serverWorld.resources.tryGet(NetworkClient)?.state).toBe(NetworkClientState.Disconnected);
    });
});
