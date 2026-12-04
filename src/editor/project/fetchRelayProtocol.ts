import type {HttpRequestInit} from "./httpFetch";

export const FETCH_RELAY_MESSAGE_TYPE = "jsengine-fetch-relay";

export type RelayedRequestInit = Omit<HttpRequestInit, "signal">;

export interface FetchRelayRequestMessage {
    readonly type: typeof FETCH_RELAY_MESSAGE_TYPE;
    readonly kind: "request";
    readonly requestId: number;
    readonly url: string;
    readonly init: RelayedRequestInit;
}

export interface FetchRelayAbortMessage {
    readonly type: typeof FETCH_RELAY_MESSAGE_TYPE;
    readonly kind: "abort";
    readonly requestId: number;
}

export type FetchRelayCallMessage = FetchRelayRequestMessage | FetchRelayAbortMessage;

export interface FetchRelayHeadMessage {
    readonly type: typeof FETCH_RELAY_MESSAGE_TYPE;
    readonly kind: "head";
    readonly requestId: number;
    readonly ok: boolean;
    readonly status: number;
}

export interface FetchRelayChunkMessage {
    readonly type: typeof FETCH_RELAY_MESSAGE_TYPE;
    readonly kind: "chunk";
    readonly requestId: number;
    readonly bytes: Uint8Array;
}

export interface FetchRelayEndMessage {
    readonly type: typeof FETCH_RELAY_MESSAGE_TYPE;
    readonly kind: "end";
    readonly requestId: number;
}

export interface FetchRelayFailedMessage {
    readonly type: typeof FETCH_RELAY_MESSAGE_TYPE;
    readonly kind: "failed";
    readonly requestId: number;
    readonly error: string;
}

export type FetchRelayAnswerMessage = FetchRelayHeadMessage | FetchRelayChunkMessage | FetchRelayEndMessage | FetchRelayFailedMessage;

type MessageFields = {readonly [key: string]: unknown};

function isFetchRelayMessage(message: unknown): message is MessageFields {
    return typeof message === "object" && message !== null && (message as MessageFields).type === FETCH_RELAY_MESSAGE_TYPE
        && Number.isSafeInteger((message as MessageFields).requestId);
}

function isOptionalString(value: unknown): boolean {
    return value === undefined || typeof value === "string";
}

function isStringRecord(value: unknown): boolean {
    return typeof value === "object" && value !== null && Object.values(value).every(entry => typeof entry === "string");
}

function isRelayedRequestInit(value: unknown): value is RelayedRequestInit {
    if (typeof value !== "object" || value === null) return false;
    const init = value as MessageFields;
    return isOptionalString(init.method) && isOptionalString(init.cache)
        && (init.body === undefined || typeof init.body === "string" || init.body instanceof Uint8Array)
        && (init.headers === undefined || isStringRecord(init.headers));
}

export function isFetchRelayCallMessage(message: unknown): message is FetchRelayCallMessage {
    if (!isFetchRelayMessage(message)) return false;
    switch (message.kind) {
        case "request":
            return typeof message.url === "string" && isRelayedRequestInit(message.init);
        case "abort":
            return true;
        default:
            return false;
    }
}

export function isFetchRelayAnswerMessage(message: unknown): message is FetchRelayAnswerMessage {
    if (!isFetchRelayMessage(message)) return false;
    switch (message.kind) {
        case "head":
            return typeof message.ok === "boolean" && Number.isSafeInteger(message.status);
        case "chunk":
            return message.bytes instanceof Uint8Array;
        case "end":
            return true;
        case "failed":
            return typeof message.error === "string";
        default:
            return false;
    }
}
