import {DEFAULT_NETWORK_LINK_SETTINGS} from "../../engine/network";

export interface WebSocketServerLimits {
    readonly maxMessageBytes?: number;
    readonly maxUnsentBytes?: number;
}

export interface ChosenWebSocketServerLimits {
    readonly maxMessageBytes: number;
    readonly maxUnsentBytes: number;
}

const DEFAULT_UNSENT_MESSAGES = 4;
const ADDRESS_IN_USE_CODE = "EADDRINUSE";

export const LISTENER_CLOSED_DETAIL = "the listener that accepted this connection closed";
export const UPGRADE_REQUIRED_STATUS = 426;
export const UPGRADE_REQUIRED_BODY = "expected a WebSocket upgrade";

export function chosenWebSocketServerLimits(limits: WebSocketServerLimits): ChosenWebSocketServerLimits {
    const maxMessageBytes = limits.maxMessageBytes ?? DEFAULT_NETWORK_LINK_SETTINGS.maxMessageBytes;
    return {maxMessageBytes, maxUnsentBytes: limits.maxUnsentBytes ?? maxMessageBytes * DEFAULT_UNSENT_MESSAGES};
}

export function tooFarBehindDetail(maxUnsentBytes: number): string {
    return `the other side reads too slowly: more than ${maxUnsentBytes} bytes wait to be sent to it`;
}

export function listenFailure(port: number, cause: unknown): unknown {
    if ((cause as {code?: unknown}).code !== ADDRESS_IN_USE_CODE) return cause;
    return new Error(`port ${port} is already in use: another program, or another game server, listens on it`, {cause});
}
