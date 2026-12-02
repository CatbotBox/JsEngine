export interface MessagePortLike {
    postMessage(message: unknown, transfer: ArrayBuffer[]): void;
    addEventListener(type: "message", listener: (event: {readonly data: unknown}) => void): void;
    start(): void;
    close(): void;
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
export type ClientBoundFrame = AcceptedFrame | RefusedFrame | DataFrame | CloseFrame;
export type ServerBoundFrame = ConnectFrame | DataFrame | CloseFrame;

export const NO_TRANSFER: ArrayBuffer[] = [];
export const PEER_CLOSE_DETAIL = "the peer closed the connection";
export const MALFORMED_FRAME_DETAIL = "received a message-port frame of an unknown shape";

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

export function isClientBoundFrame(value: unknown): value is ClientBoundFrame {
    return isPortFrame(value) && value.kind !== "connect";
}

export function isServerBoundFrame(value: unknown): value is ServerBoundFrame {
    return isPortFrame(value) && value.kind !== "accepted" && value.kind !== "refused";
}
