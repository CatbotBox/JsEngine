import {NetworkCloseReason} from "./networkCloseReason";
import type {NetworkClientTransport, NetworkTransportConnection, NetworkTransportHandlers} from "./networkTransport";
import {closeReasonOfWebSocketCode, WEBSOCKET_NORMAL_CLOSURE_CODE, webSocketCloseDetail, webSocketFailureDetail} from "./webSocketClose";
import {errorText} from "../debugging/errorText";

const ARRAY_BUFFER_BINARY_TYPE = "arraybuffer";
const TEXT_MESSAGE_DETAIL = "received a text message, expected binary";

export const CLOSE_AFTER_ERROR_WAIT_MS = 250;

export interface WebSocketMessageEvent {
    readonly data: unknown;
}

export interface WebSocketCloseEvent {
    readonly code: number;
    readonly reason: string;
}

export interface WebSocketEventListeners {
    open(event: unknown): unknown;
    message(event: WebSocketMessageEvent): unknown;
    close(event: WebSocketCloseEvent): unknown;
    error(event: unknown): unknown;
}

export interface WebSocketLike {
    binaryType: string;
    readonly readyState: number;
    onopen: WebSocketEventListeners["open"] | null;
    onmessage: WebSocketEventListeners["message"] | null;
    onclose: WebSocketEventListeners["close"] | null;
    onerror: WebSocketEventListeners["error"] | null;
    send(data: Uint8Array<ArrayBuffer>): void;
    close(code?: number, reason?: string): void;
}

export type WebSocketConstructor = new (url: string) => WebSocketLike;

class WebSocketClientConnection implements NetworkTransportConnection {
    private wasOpened = false;
    private reported = false;
    private closeWait: ReturnType<typeof setTimeout> | undefined;

    public constructor(private readonly socket: WebSocketLike, private readonly handlers: NetworkTransportHandlers) {
        socket.binaryType = ARRAY_BUFFER_BINARY_TYPE;
        socket.onopen = () => this.opened();
        socket.onmessage = event => this.messaged(event);
        socket.onclose = event => this.socketClosed(event);
        socket.onerror = event => this.failed(event);
    }

    public send(message: Uint8Array<ArrayBuffer>): void {
        this.socket.send(message);
    }

    public close(): void {
        this.reported = true;
        clearTimeout(this.closeWait);
        this.socket.close(WEBSOCKET_NORMAL_CLOSURE_CODE);
    }

    private opened(): void {
        if (this.reported) return;
        this.wasOpened = true;
        this.handlers.opened();
    }

    private messaged(event: WebSocketMessageEvent): void {
        if (this.reported) return;
        if (event.data instanceof ArrayBuffer) {
            this.handlers.received(new Uint8Array(event.data));
            return;
        }
        this.reportClosed(NetworkCloseReason.MalformedMessage, TEXT_MESSAGE_DETAIL);
        this.socket.close(WEBSOCKET_NORMAL_CLOSURE_CODE);
    }

    private failed(event: unknown): void {
        if (this.wasOpened || this.reported) return;
        this.closeWait ??= setTimeout(() => this.reportClosed(NetworkCloseReason.Refused, webSocketFailureDetail(event)), CLOSE_AFTER_ERROR_WAIT_MS);
    }

    private socketClosed(event: WebSocketCloseEvent): void {
        if (!this.wasOpened) this.reportClosed(NetworkCloseReason.Refused, webSocketCloseDetail(event.code, event.reason));
        else this.reportClosed(closeReasonOfWebSocketCode(event.code), webSocketCloseDetail(event.code, event.reason));
    }

    private reportClosed(reason: NetworkCloseReason, detail: string): void {
        if (this.reported) return;
        this.reported = true;
        clearTimeout(this.closeWait);
        this.handlers.closed(reason, detail);
    }
}

const NEVER_OPENED_CONNECTION: NetworkTransportConnection = {
    send: () => undefined,
    close: () => undefined,
};

export class WebSocketClientTransport implements NetworkClientTransport {
    public constructor(private readonly socketConstructor: WebSocketConstructor) {
    }

    public connect(url: string, handlers: NetworkTransportHandlers): NetworkTransportConnection {
        let socket: WebSocketLike;
        try {
            socket = new this.socketConstructor(url);
        } catch (error) {
            handlers.closed(NetworkCloseReason.Refused, `could not open a WebSocket to ${url}: ${errorText(error)}`);
            return NEVER_OPENED_CONNECTION;
        }
        return new WebSocketClientConnection(socket, handlers);
    }
}
