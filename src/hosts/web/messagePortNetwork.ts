import {Mulberry32Random} from "../../engine/math/randomSource";
import type {RandomSource} from "../../engine/math/randomSource";
import {NetworkCloseReason} from "../../engine/network/networkCloseReason";
import {PERFECT_NETWORK_CONDITIONS, simulatedDeliveryMs} from "../../engine/network/networkConditions";
import type {NetworkConditions} from "../../engine/network/networkConditions";
import type {
    NetworkClientTransport,
    NetworkListener,
    NetworkServerTransport,
    NetworkTransportAcceptor,
    NetworkTransportConnection,
    NetworkTransportHandlers,
} from "../../engine/network/networkTransport";

export const MESSAGE_PORT_SERVER_URL = "messageport://server";
export const DEFAULT_MESSAGE_PORT_RANDOM_SEED = 20261201;

export interface MessagePortLike {
    postMessage(message: unknown, transfer: ArrayBuffer[]): void;
    addEventListener(type: "message", listener: (event: {readonly data: unknown}) => void): void;
    start(): void;
    close(): void;
}

export interface MessagePortClientTransportOptions {
    readonly conditions?: NetworkConditions;
    readonly random?: RandomSource;
    readonly now?: () => number;
}

interface ConnectFrame {
    readonly kind: "connect";
    readonly connection: number;
}

interface AcceptedFrame {
    readonly kind: "accepted";
    readonly connection: number;
}

interface RefusedFrame {
    readonly kind: "refused";
    readonly connection: number;
    readonly detail: string;
}

interface DataFrame {
    readonly kind: "data";
    readonly connection: number;
    readonly bytes: Uint8Array;
}

interface CloseFrame {
    readonly kind: "close";
    readonly connection: number;
}

type PortFrame = ConnectFrame | AcceptedFrame | RefusedFrame | DataFrame | CloseFrame;
type ClientBoundFrame = AcceptedFrame | RefusedFrame | DataFrame | CloseFrame;
type ServerBoundFrame = ConnectFrame | DataFrame | CloseFrame;

interface ScheduledDelivery {
    readonly atMs: number;
    readonly deliver: () => void;
}

interface SimulatedLink {
    readonly conditions: NetworkConditions;
    readonly random: RandomSource;
    now(): number;
}

type ClientConnectionState = "connecting" | "open" | "closed";

const FIRST_CONNECTION_ID = 1;
const NO_DELIVERY_YET_MS = 0;
const MIN_TIMER_DELAY_MS = 1;
const NO_TRANSFER: ArrayBuffer[] = [];
const PEER_CLOSE_DETAIL = "the peer closed the connection";
const LISTENER_CLOSED_DETAIL = "the listener that accepted this connection closed";
const NOT_LISTENING_DETAIL = "nothing listens on the other end of this message port";
const MALFORMED_FRAME_DETAIL = "received a message-port frame of an unknown shape";
const DISPOSED_DETAIL = "this message-port transport was disposed";

function isPortFrame(value: unknown): value is PortFrame {
    if (typeof value !== "object" || value === null) return false;
    const frame = value as {readonly [key: string]: unknown};
    if (typeof frame.connection !== "number" || !Number.isSafeInteger(frame.connection)) return false;
    switch (frame.kind) {
        case "connect":
        case "accepted":
        case "close":
            return true;
        case "refused":
            return typeof frame.detail === "string";
        case "data":
            return frame.bytes instanceof Uint8Array;
        default:
            return false;
    }
}

function isClientBoundFrame(value: unknown): value is ClientBoundFrame {
    return isPortFrame(value) && value.kind !== "connect";
}

function isServerBoundFrame(value: unknown): value is ServerBoundFrame {
    return isPortFrame(value) && value.kind !== "accepted" && value.kind !== "refused";
}

class DelayedDelivery {
    private readonly pending: ScheduledDelivery[] = [];
    private lastDeliveryMs = NO_DELIVERY_YET_MS;
    private timer: ReturnType<typeof setTimeout> | undefined;

    public constructor(private readonly link: SimulatedLink) {
    }

    public push(deliver: () => void): void {
        const nowMs = this.link.now();
        const atMs = simulatedDeliveryMs(this.link.conditions, this.link.random, nowMs, this.lastDeliveryMs);
        this.lastDeliveryMs = atMs;
        if (this.pending.length === 0 && atMs <= nowMs) {
            deliver();
            return;
        }
        this.pending.push({atMs, deliver});
        this.arm(nowMs);
    }

    public clear(): void {
        if (this.timer !== undefined) clearTimeout(this.timer);
        this.timer = undefined;
        this.pending.length = 0;
    }

    private arm(nowMs: number): void {
        if (this.timer !== undefined || this.pending.length === 0) return;
        const waitMs = Math.max(MIN_TIMER_DELAY_MS, Math.ceil(this.pending[0].atMs - nowMs));
        this.timer = setTimeout(() => this.flush(), waitMs);
    }

    private flush(): void {
        this.timer = undefined;
        const nowMs = this.link.now();
        while (this.pending.length > 0 && this.pending[0].atMs <= nowMs) this.pending.shift()!.deliver();
        this.arm(this.link.now());
    }
}

class MessagePortClientConnection implements NetworkTransportConnection {
    private state: ClientConnectionState = "connecting";

    public constructor(private readonly transport: MessagePortClientTransport, public readonly id: number, private readonly handlers: NetworkTransportHandlers) {
    }

    public get isClosed(): boolean {
        return this.state === "closed";
    }

    public send(message: Uint8Array): void {
        if (this.state === "closed") return;
        if (this.state !== "open") throw new Error("cannot send on a message-port connection before it opened");
        const bytes = message.slice();
        this.transport.post({kind: "data", connection: this.id, bytes}, [bytes.buffer]);
    }

    public close(): void {
        if (this.state === "closed") return;
        this.state = "closed";
        this.transport.post({kind: "close", connection: this.id}, NO_TRANSFER);
    }

    public receive(frame: ClientBoundFrame): void {
        if (this.state === "closed") return;
        switch (frame.kind) {
            case "accepted":
                if (this.state !== "connecting") return;
                this.state = "open";
                this.handlers.opened();
                return;
            case "refused":
                this.state = "closed";
                this.handlers.closed(NetworkCloseReason.Refused, frame.detail);
                return;
            case "data":
                if (this.state === "open") this.handlers.received(frame.bytes);
                return;
            case "close":
                this.state = "closed";
                this.handlers.closed(NetworkCloseReason.ClosedByPeer, PEER_CLOSE_DETAIL);
                return;
        }
    }

    public refuse(detail: string): void {
        if (this.state === "closed") return;
        this.state = "closed";
        this.handlers.closed(NetworkCloseReason.Refused, detail);
    }

    public fail(reason: NetworkCloseReason, detail: string): void {
        if (this.state === "closed") return;
        this.close();
        this.handlers.closed(reason, detail);
    }
}

export class MessagePortClientTransport implements NetworkClientTransport, SimulatedLink {
    public conditions: NetworkConditions;
    public readonly random: RandomSource;
    private readonly clock: () => number;
    private readonly outgoing: DelayedDelivery;
    private readonly incoming: DelayedDelivery;
    private current: MessagePortClientConnection | undefined;
    private nextConnectionId = FIRST_CONNECTION_ID;
    private disposed = false;

    public constructor(private readonly messagePort: MessagePortLike, options: MessagePortClientTransportOptions = {}) {
        this.conditions = options.conditions ?? PERFECT_NETWORK_CONDITIONS;
        this.random = options.random ?? new Mulberry32Random(DEFAULT_MESSAGE_PORT_RANDOM_SEED);
        this.clock = options.now ?? (() => performance.now());
        this.outgoing = new DelayedDelivery(this);
        this.incoming = new DelayedDelivery(this);
        messagePort.addEventListener("message", event => this.portMessage(event.data));
        messagePort.start();
    }

    public now(): number {
        return this.clock();
    }

    public connect(url: string, handlers: NetworkTransportHandlers): NetworkTransportConnection {
        if (this.current !== undefined && !this.current.isClosed) throw new Error("a message-port transport carries one connection at a time; close the previous one first");
        const connection = new MessagePortClientConnection(this, this.nextConnectionId++, handlers);
        this.current = connection;
        if (this.disposed) connection.refuse(DISPOSED_DETAIL);
        else if (url !== MESSAGE_PORT_SERVER_URL) connection.refuse(`${url} is not ${MESSAGE_PORT_SERVER_URL}, the only server a message-port transport reaches`);
        else this.post({kind: "connect", connection: connection.id}, NO_TRANSFER);
        return connection;
    }

    public post(frame: ServerBoundFrame, transfer: ArrayBuffer[]): void {
        if (this.disposed) return;
        this.outgoing.push(() => {
            if (!this.disposed) this.messagePort.postMessage(frame, transfer);
        });
    }

    public dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.outgoing.clear();
        this.incoming.clear();
        this.messagePort.close();
    }

    private portMessage(data: unknown): void {
        if (this.disposed) return;
        if (!isClientBoundFrame(data)) {
            this.current?.fail(NetworkCloseReason.MalformedMessage, MALFORMED_FRAME_DETAIL);
            return;
        }
        this.incoming.push(() => this.deliver(data));
    }

    private deliver(frame: ClientBoundFrame): void {
        const connection = this.current;
        if (!this.disposed && connection !== undefined && connection.id === frame.connection) connection.receive(frame);
    }
}

class MessagePortServerConnection implements NetworkTransportConnection {
    public handlers: NetworkTransportHandlers | undefined;
    private closed = false;

    public constructor(private readonly endpoint: MessagePortServerEndpoint, public readonly id: number) {
    }

    public send(message: Uint8Array): void {
        if (this.closed) return;
        const bytes = message.slice();
        this.endpoint.post({kind: "data", connection: this.id, bytes}, [bytes.buffer]);
    }

    public close(): void {
        if (this.closed) return;
        this.closed = true;
        this.endpoint.post({kind: "close", connection: this.id}, NO_TRANSFER);
    }

    public opened(): void {
        if (!this.closed) this.handlers?.opened();
    }

    public receive(bytes: Uint8Array): void {
        if (!this.closed) this.handlers?.received(bytes);
    }

    public closedByPeer(): void {
        if (this.closed) return;
        this.closed = true;
        this.handlers?.closed(NetworkCloseReason.ClosedByPeer, PEER_CLOSE_DETAIL);
    }

    public fail(reason: NetworkCloseReason, detail: string): void {
        if (this.closed) return;
        this.close();
        this.handlers?.closed(reason, detail);
    }
}

class MessagePortServerEndpoint {
    private connection: MessagePortServerConnection | undefined;
    private retired = false;

    public constructor(private readonly messagePort: MessagePortLike, private readonly transport: MessagePortServerTransport) {
        messagePort.addEventListener("message", event => this.received(event.data));
        messagePort.start();
    }

    public post(frame: ClientBoundFrame, transfer: ArrayBuffer[]): void {
        if (!this.retired) this.messagePort.postMessage(frame, transfer);
    }

    public retire(reason: NetworkCloseReason, detail: string): void {
        if (this.retired) return;
        this.connection?.fail(reason, detail);
        this.retired = true;
        this.messagePort.close();
    }

    private received(data: unknown): void {
        if (this.retired) return;
        if (!isServerBoundFrame(data)) {
            this.connection?.fail(NetworkCloseReason.MalformedMessage, MALFORMED_FRAME_DETAIL);
            return;
        }
        const connection = this.connection;
        switch (data.kind) {
            case "connect":
                this.connect(data.connection);
                return;
            case "data":
                if (connection?.id === data.connection) connection.receive(data.bytes);
                return;
            case "close":
                if (connection?.id === data.connection) connection.closedByPeer();
                return;
        }
    }

    private connect(id: number): void {
        this.connection?.closedByPeer();
        this.connection = undefined;
        const accept = this.transport.acceptor;
        if (accept === undefined) {
            this.post({kind: "refused", connection: id, detail: NOT_LISTENING_DETAIL}, NO_TRANSFER);
            return;
        }
        const connection = new MessagePortServerConnection(this, id);
        this.connection = connection;
        connection.handlers = accept(connection);
        this.post({kind: "accepted", connection: id}, NO_TRANSFER);
        connection.opened();
    }
}

class MessagePortListener implements NetworkListener {
    public constructor(private readonly transport: MessagePortServerTransport, public readonly port: number, public readonly accept: NetworkTransportAcceptor) {
    }

    public close(): void {
        this.transport.stopListening(this);
    }
}

export class MessagePortServerTransport implements NetworkServerTransport {
    private listener: MessagePortListener | undefined;
    private readonly endpoints = new Set<MessagePortServerEndpoint>();

    public get isListening(): boolean {
        return this.listener !== undefined;
    }

    public get acceptor(): NetworkTransportAcceptor | undefined {
        return this.listener?.accept;
    }

    public addPort(messagePort: MessagePortLike): void {
        this.endpoints.add(new MessagePortServerEndpoint(messagePort, this));
    }

    public listen(port: number, accept: NetworkTransportAcceptor): NetworkListener {
        if (this.listener !== undefined) throw new Error("this message-port transport already listens; close its listener before listening again");
        const listener = new MessagePortListener(this, port, accept);
        this.listener = listener;
        return listener;
    }

    public stopListening(listener: MessagePortListener): void {
        if (this.listener !== listener) return;
        this.listener = undefined;
        for (const endpoint of this.endpoints) endpoint.retire(NetworkCloseReason.ClosedLocally, LISTENER_CLOSED_DETAIL);
        this.endpoints.clear();
    }
}
