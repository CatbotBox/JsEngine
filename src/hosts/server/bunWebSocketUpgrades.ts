import {
    closeReasonOfWebSocketCode,
    NetworkCloseReason,
    WEBSOCKET_NORMAL_CLOSURE_CODE,
    webSocketCloseDetail,
} from "../../engine/network";
import type {NetworkTransportAcceptor, NetworkTransportConnection, NetworkTransportHandlers} from "../../engine/network";
import {WEBSOCKET_UNSUPPORTED_DATA_CODE} from "./webSocketFrames";
import {clientKeyOf} from "./clientAddress";
import {AddresslessConnectionWarning, chosenWebSocketServerLimits, FOREIGN_PAGE_BODY, FOREIGN_PAGE_STATUS, isAllowedOrigin, LISTENER_CLOSED_DETAIL, ORIGIN_HEADER, tooFarBehindDetail, UPGRADE_REQUIRED_BODY, UPGRADE_REQUIRED_STATUS} from "./webSocketServerLimits";
import type {ChosenWebSocketServerLimits, WebSocketServerLimits} from "./webSocketServerLimits";

export interface BunSocketData {
    readonly accept: NetworkTransportAcceptor;
    readonly clientAddressOrNone: string | undefined;
    connection: BunWebSocketConnection | undefined;
}

export interface BunSocket {
    readonly data: BunSocketData;
    send(message: Uint8Array): number;
    close(code?: number): void;
    terminate(): void;
}

export interface BunUpgradingServer {
    upgrade(request: Request, options: {data: BunSocketData}): boolean;

    requestIP?(request: Request): {readonly address: string} | null;
}

export interface BunWebSocketHandlers {
    readonly perMessageDeflate: boolean;
    readonly maxPayloadLength: number;
    readonly backpressureLimit: number;
    readonly closeOnBackpressureLimit: boolean;
    open(socket: BunSocket): void;
    message(socket: BunSocket, message: string | Uint8Array): void;
    close(socket: BunSocket, code: number, reason: string): void;
}

const PER_MESSAGE_DEFLATE = true;
const CLOSE_WHEN_TOO_FAR_BEHIND = true;
const NOTHING_SENT = 0;
const TEXT_MESSAGE_DETAIL = "received a text message, expected binary";

class BunWebSocketConnection implements NetworkTransportConnection {
    private handlers: NetworkTransportHandlers | undefined;
    private finished = false;

    public constructor(private readonly socket: BunSocket, private readonly limits: ChosenWebSocketServerLimits, private readonly connections: Set<BunWebSocketConnection>) {
    }

    public get clientAddressOrNone(): string | undefined {
        return this.socket.data.clientAddressOrNone;
    }

    public open(accept: NetworkTransportAcceptor): void {
        this.connections.add(this);
        this.handlers = accept(this);
        if (!this.finished) this.handlers.opened();
    }

    public send(message: Uint8Array): void {
        if (this.finished || message.length === 0 || this.socket.send(message) !== NOTHING_SENT) return;
        this.reportClosed(NetworkCloseReason.TransportError, tooFarBehindDetail(this.limits.maxUnsentBytes));
        this.socket.terminate();
    }

    public close(): void {
        this.finish();
        this.socket.close(WEBSOCKET_NORMAL_CLOSURE_CODE);
    }

    public closeFromListener(): void {
        this.reportClosed(NetworkCloseReason.ClosedLocally, LISTENER_CLOSED_DETAIL);
        this.socket.close(WEBSOCKET_NORMAL_CLOSURE_CODE);
    }

    public messaged(message: string | Uint8Array): void {
        if (this.finished) return;
        if (typeof message !== "string") {
            this.handlers!.received(new Uint8Array(message));
            return;
        }
        this.reportClosed(NetworkCloseReason.MalformedMessage, TEXT_MESSAGE_DETAIL);
        this.socket.close(WEBSOCKET_UNSUPPORTED_DATA_CODE);
    }

    public socketClosed(code: number, reason: string): void {
        this.reportClosed(closeReasonOfWebSocketCode(code), webSocketCloseDetail(code, reason));
    }

    private reportClosed(reason: NetworkCloseReason, detail: string): void {
        if (this.finished) return;
        this.finish();
        this.handlers?.closed(reason, detail);
    }

    private finish(): void {
        this.finished = true;
        this.connections.delete(this);
    }
}

export class BunWebSocketUpgrades {
    public readonly handlers: BunWebSocketHandlers;
    private readonly connections = new Set<BunWebSocketConnection>();
    private readonly addresslessWarning: AddresslessConnectionWarning;

    public constructor(private readonly limits: WebSocketServerLimits = {}) {
        this.addresslessWarning = new AddresslessConnectionWarning(limits.warnWithoutClientAddress === true);
        const chosen = chosenWebSocketServerLimits(limits);
        this.handlers = {
            perMessageDeflate: PER_MESSAGE_DEFLATE,
            maxPayloadLength: chosen.maxMessageBytes,
            backpressureLimit: chosen.maxUnsentBytes,
            closeOnBackpressureLimit: CLOSE_WHEN_TOO_FAR_BEHIND,
            open: socket => {
                const connection = new BunWebSocketConnection(socket, chosen, this.connections);
                socket.data.connection = connection;
                connection.open(socket.data.accept);
            },
            message: (socket, message) => socket.data.connection?.messaged(message),
            close: (socket, code, reason) => socket.data.connection?.socketClosed(code, reason),
        };
    }

    public accept(request: Request, server: BunUpgradingServer, accept: NetworkTransportAcceptor): Response | undefined {
        if (!isAllowedOrigin(request.headers.get(ORIGIN_HEADER), this.limits.allowedOriginsOrNoneForAll)) return new Response(FOREIGN_PAGE_BODY, {status: FOREIGN_PAGE_STATUS});
        const clientAddressOrNone = clientKeyOf(server.requestIP?.(request)?.address, request.headers);
        this.addresslessWarning.noteClientKey(clientAddressOrNone);
        if (server.upgrade(request, {data: {accept, clientAddressOrNone, connection: undefined}})) return undefined;
        return new Response(UPGRADE_REQUIRED_BODY, {status: UPGRADE_REQUIRED_STATUS});
    }

    public close(): void {
        for (const connection of [...this.connections]) connection.closeFromListener();
    }
}
