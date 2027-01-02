import {DEFAULT_NETWORK_LINK_SETTINGS} from "../../engine/network";

export interface WebSocketServerLimits {
    readonly maxMessageBytes?: number;
    readonly maxUnsentBytes?: number;
    readonly allowedOriginsOrNoneForAll?: readonly string[];
    readonly warnWithoutClientAddress?: boolean;
}

export interface ChosenWebSocketServerLimits {
    readonly maxMessageBytes: number;
    readonly maxUnsentBytes: number;
}

const DEFAULT_UNSENT_MESSAGES = 4;
const ADDRESS_IN_USE_CODE = "EADDRINUSE";

export const LISTENER_CLOSED_DETAIL = "the listener that accepted this connection closed";
export const UPGRADE_REQUIRED_STATUS = 426;
export const FOREIGN_PAGE_STATUS = 403;
export const FOREIGN_PAGE_BODY = "this server takes no players from that page";
export const ORIGIN_HEADER = "origin";
export const UPGRADE_REQUIRED_BODY = "expected a WebSocket upgrade";

export function chosenWebSocketServerLimits(limits: WebSocketServerLimits): ChosenWebSocketServerLimits {
    const maxMessageBytes = limits.maxMessageBytes ?? DEFAULT_NETWORK_LINK_SETTINGS.maxMessageBytes;
    return {maxMessageBytes, maxUnsentBytes: limits.maxUnsentBytes ?? maxMessageBytes * DEFAULT_UNSENT_MESSAGES};
}

export const ADDRESSLESS_CONNECTION_WARNING = "A player connected with no network address. If this server is reachable from the internet, put it behind a proxy that sets X-Forwarded-For; without an address the per-address and per-network limits can't hold anyone back.";

export class AddresslessConnectionWarning {
    private warned = false;

    public constructor(private readonly active: boolean) {
    }

    public noteClientKey(clientKeyOrNone: string | undefined): void {
        if (!this.active || this.warned || clientKeyOrNone !== undefined) return;
        this.warned = true;
        console.warn(ADDRESSLESS_CONNECTION_WARNING);
    }
}

export function isAllowedOrigin(originOrNull: string | null, allowedOrNoneForAll: readonly string[] | undefined): boolean {
    return originOrNull === null || allowedOrNoneForAll === undefined || allowedOrNoneForAll.includes(originOrNull.toLowerCase());
}

export function tooFarBehindDetail(maxUnsentBytes: number): string {
    return `the other side reads too slowly: more than ${maxUnsentBytes} bytes wait to be sent to it`;
}

export function listenFailure(port: number, cause: unknown): unknown {
    if ((cause as {code?: unknown}).code !== ADDRESS_IN_USE_CODE) return cause;
    return new Error(`port ${port} is already in use: another program, or another game server, listens on it`, {cause});
}
