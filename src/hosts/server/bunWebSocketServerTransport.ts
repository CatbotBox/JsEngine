import {
    closeReasonOfWebSocketCode,
    DEFAULT_NETWORK_LINK_SETTINGS,
    NetworkCloseReason,
    WEBSOCKET_NORMAL_CLOSURE_CODE,
    webSocketCloseDetail,
} from "../../engine/network";
import type {
    NetworkTransportConnection,
    NetworkTransportAcceptor,
    NetworkTransportHandlers,
    NetworkListener,
    NetworkServerTransport,
} from "../../engine/network";
import {optionalFeature} from "../../engine/platform";

export interface BunWebSocketServerTransportOptions {
    readonly maxMessageBytes?: number;
    readonly hostname?: string;
}

interface BunSocketData {
    connection: BunWebSocketConnection | undefined;
}

interface BunSocket {
    readonly data: BunSocketData;
    send(message: Uint8Array): unknown;
    close(code?: number): void;
}

interface BunServer {
    readonly port: number | undefined;
    stop(closeActiveConnections?: boolean): unknown;
    upgrade(request: Request, options: {data: BunSocketData}): boolean;
}

const UPGRADE_REQUIRED_STATUS = 426;
const UPGRADE_REQUIRED_BODY = "expected a WebSocket upgrade";
const PER_MESSAGE_DEFLATE = true;
const LET_CLOSING_CONNECTIONS_FINISH = false;
const TEXT_MESSAGE_DETAIL = "received a text message, expected binary";
const LISTENER_CLOSED_DETAIL = "the listener that accepted this connection closed";
const ADDRESS_IN_USE_CODE = "EADDRINUSE";

function servedOrPortInUse(port: number, serve: () => BunServer | undefined): BunServer {
    let server: BunServer | undefined;
    try {
        server = serve();
    } catch (error) {
        if ((error as {code?: unknown}).code !== ADDRESS_IN_USE_CODE) throw error;
        throw new Error(`port ${port} is already in use: another program, or another game server, listens on it`, {cause: error});
    }
    if (server === undefined) throw new Error(`serving WebSocket connections on port ${port} needs the bun runtime`);
    return server;
}

class BunWebSocketConnection implements NetworkTransportConnection {
    private handlers: NetworkTransportHandlers | undefined;
    private reported = false;

    public constructor(private readonly socket: BunSocket, private readonly connections: Set<BunWebSocketConnection>) {
    }

    public open(accept: NetworkTransportAcceptor): void {
        this.connections.add(this);
        this.handlers = accept(this);
        if (!this.reported) this.handlers.opened();
    }

    public send(message: Uint8Array): void {
        this.socket.send(message);
    }

    public close(): void {
        this.reported = true;
        this.connections.delete(this);
        this.socket.close(WEBSOCKET_NORMAL_CLOSURE_CODE);
    }

    public closeFromListener(): void {
        this.reportClosed(NetworkCloseReason.ClosedLocally, LISTENER_CLOSED_DETAIL);
        this.socket.close(WEBSOCKET_NORMAL_CLOSURE_CODE);
    }

    public messaged(message: string | Uint8Array): void {
        if (this.reported) return;
        if (typeof message !== "string") {
            this.handlers!.received(new Uint8Array(message));
            return;
        }
        this.reportClosed(NetworkCloseReason.MalformedMessage, TEXT_MESSAGE_DETAIL);
        this.socket.close(WEBSOCKET_NORMAL_CLOSURE_CODE);
    }

    public socketClosed(code: number, reason: string): void {
        this.reportClosed(closeReasonOfWebSocketCode(code), webSocketCloseDetail(code, reason));
    }

    private reportClosed(reason: NetworkCloseReason, detail: string): void {
        this.connections.delete(this);
        if (this.reported) return;
        this.reported = true;
        this.handlers?.closed(reason, detail);
    }
}

class BunWebSocketListener implements NetworkListener {
    public constructor(private readonly server: BunServer, public readonly port: number, private readonly connections: Set<BunWebSocketConnection>) {
    }

    public close(): void {
        for (const connection of [...this.connections]) connection.closeFromListener();
        void this.server.stop(LET_CLOSING_CONNECTIONS_FINISH);
    }
}

export class BunWebSocketServerTransport implements NetworkServerTransport {
    private readonly maxMessageBytes: number;
    private readonly hostname: string | undefined;

    public constructor(options: BunWebSocketServerTransportOptions = {}) {
        this.maxMessageBytes = options.maxMessageBytes ?? DEFAULT_NETWORK_LINK_SETTINGS.maxMessageBytes;
        this.hostname = options.hostname;
    }

    public listen(port: number, accept: NetworkTransportAcceptor): NetworkListener {
        const connections = new Set<BunWebSocketConnection>();
        const server = servedOrPortInUse(port, () => optionalFeature("bun", (): BunServer => Bun.serve({
            port,
            hostname: this.hostname,
            fetch(request: Request, upgrader: BunServer): Response | undefined {
                const data: BunSocketData = {connection: undefined};
                return upgrader.upgrade(request, {data}) ? undefined : new Response(UPGRADE_REQUIRED_BODY, {status: UPGRADE_REQUIRED_STATUS});
            },
            websocket: {
                perMessageDeflate: PER_MESSAGE_DEFLATE,
                maxPayloadLength: this.maxMessageBytes,
                open(socket: BunSocket): void {
                    const connection = new BunWebSocketConnection(socket, connections);
                    socket.data.connection = connection;
                    connection.open(accept);
                },
                message(socket: BunSocket, message: string | Uint8Array): void {
                    socket.data.connection?.messaged(message);
                },
                close(socket: BunSocket, code: number, reason: string): void {
                    socket.data.connection?.socketClosed(code, reason);
                },
            },
        })));
        const boundPort = server.port;
        if (boundPort === undefined) throw new Error(`Bun.serve did not report the port it listens on (asked for ${port})`);
        return new BunWebSocketListener(server, boundPort, connections);
    }
}
