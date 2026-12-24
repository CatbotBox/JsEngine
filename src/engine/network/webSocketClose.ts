import {NetworkCloseReason} from "./networkCloseReason";

export const WEBSOCKET_NORMAL_CLOSURE_CODE = 1000;
export const WEBSOCKET_GOING_AWAY_CODE = 1001;
export const WEBSOCKET_MESSAGE_TOO_BIG_CODE = 1009;

const FAILED_DETAIL = "the WebSocket could not connect";

export function closeReasonOfWebSocketCode(code: number): NetworkCloseReason {
    if (code === WEBSOCKET_MESSAGE_TOO_BIG_CODE) return NetworkCloseReason.MessageTooLarge;
    if (code === WEBSOCKET_NORMAL_CLOSURE_CODE || code === WEBSOCKET_GOING_AWAY_CODE) return NetworkCloseReason.ClosedByPeer;
    return NetworkCloseReason.TransportError;
}

export function webSocketCloseDetail(code: number, reason: string): string {
    return reason.length > 0 ? `WebSocket closed with code ${code}: ${reason}` : `WebSocket closed with code ${code}`;
}

export function webSocketFailureDetail(errorEvent: unknown): string {
    const message = (errorEvent as {readonly message?: unknown} | null | undefined)?.message;
    return typeof message === "string" && message.length > 0 ? `${FAILED_DETAIL}: ${message}` : FAILED_DETAIL;
}
