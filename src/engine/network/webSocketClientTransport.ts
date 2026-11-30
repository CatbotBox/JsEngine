import {NetworkCloseReason} from "./networkCloseReason";
import type {NetworkClientTransport, NetworkTransportConnection, NetworkTransportHandlers} from "./networkTransport";

export const WEBSOCKET_NORMAL_CLOSURE_CODE = 1000;
export const WEBSOCKET_GOING_AWAY_CODE = 1001;
export const WEBSOCKET_MESSAGE_TOO_BIG_CODE = 1009;

const ARRAY_BUFFER_BINARY_TYPE = "arraybuffer";
const TEXT_MESSAGE_DETAIL = "received a text message, expected binary";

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
    send(data: Uint8Array): void;
    close(code?: number, reason?: string): void;
}

export type WebSocketConstructor = new (url: string) => WebSocketLike;

export function closeReasonOfWebSocketCode(code: number): NetworkCloseReason {
    if (code === WEBSOCKET_MESSAGE_TOO_BIG_CODE) return NetworkCloseReason.MessageTooLarge;
    if (code === WEBSOCKET_NORMAL_CLOSURE_CODE || code === WEBSOCKET_GOING_AWAY_CODE) return NetworkCloseReason.ClosedByPeer;
    return NetworkCloseReason.TransportError;
}

export function webSocketCloseDetail(code: number, reason: string): string {
    return reason.length > 0 ? `WebSocket closed with code ${code}: ${reason}` : `WebSocket closed with code ${code}`;
}

class WebSocketClientConnection implements NetworkTransportConnection {
    private wasOpened = false;
    private reported = false;

    public constructor(private readonly socket: WebSocketLike, private readonly handlers: NetworkTransportHandlers) {
        socket.binaryType = ARRAY_BUFFER_BINARY_TYPE;
        socket.onopen = () => this.opened();
        socket.onmessage = event => this.messaged(event);
        socket.onclose = event => this.socketClosed(event);
        socket.onerror = () => undefined;
    }

    public send(message: Uint8Array): void {
        this.socket.send(message);
    }

    public close(): void {
        this.reported = true;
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

    private socketClosed(event: WebSocketCloseEvent): void {
        if (!this.wasOpened) this.reportClosed(NetworkCloseReason.Refused, webSocketCloseDetail(event.code, event.reason));
        else this.reportClosed(closeReasonOfWebSocketCode(event.code), webSocketCloseDetail(event.code, event.reason));
    }

    private reportClosed(reason: NetworkCloseReason, detail: string): void {
        if (this.reported) return;
        this.reported = true;
        this.handlers.closed(reason, detail);
    }
}

export class WebSocketClientTransport implements NetworkClientTransport {
    public constructor(private readonly socketConstructor: WebSocketConstructor) {
    }

    public connect(url: string, handlers: NetworkTransportHandlers): NetworkTransportConnection {
        return new WebSocketClientConnection(new this.socketConstructor(url), handlers);
    }
}
