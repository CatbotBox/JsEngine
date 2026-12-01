import {NetworkCloseReason} from "../../engine/network/networkCloseReason";
import type {
    NetworkListener,
    NetworkServerTransport,
    NetworkTransportAcceptor,
    NetworkTransportConnection,
    NetworkTransportHandlers,
} from "../../engine/network/networkTransport";
import {isServerBoundFrame, MALFORMED_FRAME_DETAIL, NO_TRANSFER, PEER_CLOSE_DETAIL} from "./messagePortFrames";
import type {ClientBoundFrame, MessagePortLike} from "./messagePortFrames";

const LISTENER_CLOSED_DETAIL = "the listener that accepted this connection closed";
const NOT_LISTENING_DETAIL = "nothing listens on the other end of this message port";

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
