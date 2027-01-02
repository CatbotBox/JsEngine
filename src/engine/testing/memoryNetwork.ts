import {Mulberry32Random} from "../math/randomSource";
import {NetworkCloseReason} from "../network/networkCloseReason";
import {PERFECT_NETWORK_CONDITIONS, simulatedDeliveryMs} from "../network/networkConditions";
import type {NetworkConditions} from "../network/networkConditions";
import type {
    NetworkClientTransport,
    NetworkTransportConnection,
    NetworkTransportAcceptor,
    NetworkTransportHandlers,
    NetworkListener,
    NetworkServerTransport,
} from "../network/networkTransport";

export type MemoryNetworkConditions = NetworkConditions;

export const PERFECT_MEMORY_NETWORK_CONDITIONS: MemoryNetworkConditions = PERFECT_NETWORK_CONDITIONS;

export interface MemoryNetworkOptions {
    readonly seed: number;
    readonly conditions?: MemoryNetworkConditions;
}

const MEMORY_URL_PREFIX = "memory://localhost:";
const MEMORY_URL_PATTERN = /^memory:\/\/localhost:(\d+)$/;
const MEMORY_URL_PORT_GROUP = 1;
const ANY_FREE_PORT = 0;
const FIRST_AUTOMATIC_PORT = 1;
const PEER_CLOSE_DETAIL = "the peer closed the connection";
const LISTENER_CLOSED_DETAIL = "the listener that accepted this connection closed";

export function memoryNetworkUrl(port: number): string {
    return `${MEMORY_URL_PREFIX}${port}`;
}

function portOfMemoryUrl(url: string): number {
    const match = MEMORY_URL_PATTERN.exec(url);
    if (match === null) throw new Error(`not a memory network URL: ${url}`);
    return Number(match[MEMORY_URL_PORT_GROUP]);
}

interface ScheduledEvent {
    readonly atMs: number;
    readonly deliver: () => void;
}

class MemoryCable {
    public severed = false;
}

class MemoryConnectionEnd implements NetworkTransportConnection {
    public peer!: MemoryConnectionEnd;
    public handlers: NetworkTransportHandlers | undefined;
    public isOpen = false;
    public isClosed = false;
    public lastDeliverAtMs = 0;

    public constructor(private readonly simulation: MemoryNetworkSimulation, public readonly cable: MemoryCable, public readonly clientAddressOrNone?: string) {
    }

    public send(message: Uint8Array): void {
        if (this.isClosed || this.cable.severed) return;
        if (!this.isOpen) throw new Error("cannot send on a memory connection before it opened");
        const copy = message.slice();
        const peer = this.peer;
        this.simulation.transmit(this, () => peer.deliverMessage(copy));
    }

    public close(): void {
        if (this.isClosed) return;
        this.markClosed();
        const peer = this.peer;
        this.simulation.transmit(this, () => peer.deliverPeerClose());
    }

    public deliverOpened(): void {
        if (this.isClosed) return;
        this.isOpen = true;
        this.handlers!.opened();
    }

    public deliverMessage(message: Uint8Array): void {
        if (this.isClosed) return;
        this.handlers!.received(message);
    }

    public deliverPeerClose(): void {
        if (this.isClosed) return;
        this.markClosed();
        this.handlers?.closed(NetworkCloseReason.ClosedByPeer, PEER_CLOSE_DETAIL);
    }

    public closeFromListener(): void {
        if (this.isClosed) return;
        this.close();
        this.handlers?.closed(NetworkCloseReason.ClosedLocally, LISTENER_CLOSED_DETAIL);
    }

    public deliverRefused(port: number): void {
        if (this.isClosed) return;
        this.peer.isClosed = true;
        this.markClosed();
        this.handlers!.closed(NetworkCloseReason.Refused, `nothing listens on ${memoryNetworkUrl(port)}`);
    }

    private markClosed(): void {
        this.isClosed = true;
        if (this.peer.isClosed) this.simulation.forgetCable(this.cable);
    }
}

class MemoryListener implements NetworkListener {
    private readonly connections = new Set<MemoryConnectionEnd>();

    public constructor(private readonly simulation: MemoryNetworkSimulation, public readonly port: number, private readonly acceptor: NetworkTransportAcceptor) {
    }

    public accept(connection: MemoryConnectionEnd): NetworkTransportHandlers {
        this.connections.add(connection);
        return this.acceptor(connection);
    }

    public close(): void {
        this.simulation.stopListening(this);
        for (const connection of this.connections) connection.closeFromListener();
        this.connections.clear();
    }
}

class MemoryNetworkSimulation {
    public nowMs = 0;
    private readonly random: Mulberry32Random;
    private readonly queue: ScheduledEvent[] = [];
    private readonly cables = new Set<MemoryCable>();
    private readonly listeners = new Map<number, MemoryListener>();
    private nextAutomaticPort = FIRST_AUTOMATIC_PORT;

    public constructor(seed: number, public conditions: MemoryNetworkConditions) {
        this.random = new Mulberry32Random(seed);
    }

    public transmit(sender: MemoryConnectionEnd, deliver: () => void): void {
        const deliverAtMs = simulatedDeliveryMs(this.conditions, this.random, this.nowMs, sender.lastDeliverAtMs);
        sender.lastDeliverAtMs = deliverAtMs;
        const cable = sender.cable;
        const later = this.queue.findIndex(event => event.atMs > deliverAtMs);
        this.queue.splice(later < 0 ? this.queue.length : later, 0, {
            atMs: deliverAtMs,
            deliver: () => {
                if (!cable.severed) deliver();
            },
        });
    }

    public advance(ms: number): void {
        if (!(ms >= 0)) throw new Error(`a memory network advances by a non-negative time, got ${ms} ms`);
        const targetMs = this.nowMs + ms;
        while (this.queue.length > 0 && this.queue[0].atMs <= targetMs) {
            const event = this.queue.shift()!;
            this.nowMs = event.atMs;
            event.deliver();
        }
        this.nowMs = targetMs;
    }

    public connect(url: string, handlers: NetworkTransportHandlers, clientAddressOrNone?: string): NetworkTransportConnection {
        const port = portOfMemoryUrl(url);
        const cable = new MemoryCable();
        const client = new MemoryConnectionEnd(this, cable);
        const server = new MemoryConnectionEnd(this, cable, clientAddressOrNone);
        client.peer = server;
        server.peer = client;
        client.handlers = handlers;
        this.cables.add(cable);
        if (this.listeners.has(port)) this.transmit(client, () => this.arrive(port, server));
        else this.transmit(server, () => client.deliverRefused(port));
        return client;
    }

    public listen(port: number, accept: NetworkTransportAcceptor): NetworkListener {
        const resolvedPort = port === ANY_FREE_PORT ? this.takeFreePort() : port;
        if (this.listeners.has(resolvedPort)) throw new Error(`${memoryNetworkUrl(resolvedPort)} already has a listener`);
        const listener = new MemoryListener(this, resolvedPort, accept);
        this.listeners.set(resolvedPort, listener);
        return listener;
    }

    public stopListening(listener: MemoryListener): void {
        if (this.listeners.get(listener.port) === listener) this.listeners.delete(listener.port);
    }

    public forgetCable(cable: MemoryCable): void {
        this.cables.delete(cable);
    }

    public disconnectSilently(): void {
        for (const cable of this.cables) cable.severed = true;
        this.cables.clear();
    }

    private arrive(port: number, server: MemoryConnectionEnd): void {
        const client = server.peer;
        const listener = this.listeners.get(port);
        if (listener === undefined) {
            this.transmit(server, () => client.deliverRefused(port));
            return;
        }
        server.handlers = listener.accept(server);
        this.transmit(server, () => client.deliverOpened());
        server.isOpen = true;
        if (!server.isClosed) server.handlers.opened();
    }

    private takeFreePort(): number {
        let port = this.nextAutomaticPort;
        while (this.listeners.has(port)) port++;
        this.nextAutomaticPort = port + 1;
        return port;
    }
}

export class MemoryNetwork {
    public readonly now: () => number;
    public readonly clientTransport: NetworkClientTransport;
    public readonly serverTransport: NetworkServerTransport;
    private readonly simulation: MemoryNetworkSimulation;

    public constructor(options: MemoryNetworkOptions) {
        const simulation = new MemoryNetworkSimulation(options.seed, options.conditions ?? PERFECT_MEMORY_NETWORK_CONDITIONS);
        this.simulation = simulation;
        this.now = () => simulation.nowMs;
        this.clientTransport = {connect: (url, handlers) => simulation.connect(url, handlers)};
        this.serverTransport = {listen: (port, accept) => simulation.listen(port, accept)};
    }

    public clientTransportFrom(address: string): NetworkClientTransport {
        return {connect: (url, handlers) => this.simulation.connect(url, handlers, address)};
    }

    public get conditions(): MemoryNetworkConditions {
        return this.simulation.conditions;
    }

    public set conditions(conditions: MemoryNetworkConditions) {
        this.simulation.conditions = conditions;
    }

    public advance(ms: number): void {
        this.simulation.advance(ms);
    }

    public disconnectSilently(): void {
        this.simulation.disconnectSilently();
    }
}
