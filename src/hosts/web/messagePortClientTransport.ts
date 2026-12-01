import {Mulberry32Random} from "../../engine/math/randomSource";
import type {RandomSource} from "../../engine/math/randomSource";
import {NetworkCloseReason} from "../../engine/network/networkCloseReason";
import {PERFECT_NETWORK_CONDITIONS} from "../../engine/network/networkConditions";
import type {NetworkConditions} from "../../engine/network/networkConditions";
import type {NetworkClientTransport, NetworkTransportConnection, NetworkTransportHandlers} from "../../engine/network/networkTransport";
import {DelayedDelivery} from "./delayedDelivery";
import type {SimulatedLink} from "./delayedDelivery";
import {isClientBoundFrame, MALFORMED_FRAME_DETAIL, NO_TRANSFER, PEER_CLOSE_DETAIL} from "./messagePortFrames";
import type {ClientBoundFrame, MessagePortLike, ServerBoundFrame} from "./messagePortFrames";

export const MESSAGE_PORT_SERVER_URL = "messageport://server";
export const DEFAULT_MESSAGE_PORT_RANDOM_SEED = 20261201;

export interface MessagePortClientTransportOptions {
    readonly conditions?: NetworkConditions;
    readonly random?: RandomSource;
    readonly now?: () => number;
}

type ClientConnectionState = "connecting" | "open" | "closed";

const FIRST_CONNECTION_ID = 1;
const DISPOSED_DETAIL = "this message-port transport was disposed";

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
