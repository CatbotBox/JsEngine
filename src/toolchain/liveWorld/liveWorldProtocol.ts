import type {EditorMode, EditorRequest} from "../../editor/editorProtocol";
import {isEditorRequest} from "../../editor/editorProtocolGuards";

export type LiveWorldCall =
    | {readonly kind: "editor"; readonly request: EditorRequest}
    | {readonly kind: "status"}
    | {readonly kind: "stop"};

export interface LiveWorldStatus {
    readonly mode: EditorMode;
    readonly gameplayTicks: number;
    readonly entityCount: number;
    readonly worldStoppedError: string | null;
    readonly failureOrNull: string | null;
}

export type LiveWorldAnswer =
    | {readonly ok: true; readonly result: unknown}
    | {readonly ok: false; readonly error: string};

export const LIVE_WORLD_HOSTNAME = "127.0.0.1";
export const AUTHORIZATION_HEADER = "Authorization";
export const BEARER_PREFIX = "Bearer ";

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isLiveWorldCall(value: unknown): value is LiveWorldCall {
    if (!isRecord(value)) return false;
    switch (value.kind) {
        case "editor":
            return isEditorRequest(value.request);
        case "status":
        case "stop":
            return true;
        default:
            return false;
    }
}

export function isLiveWorldAnswer(value: unknown): value is LiveWorldAnswer {
    if (!isRecord(value)) return false;
    if (value.ok === true) return "result" in value;
    return value.ok === false && typeof value.error === "string";
}

export function liveWorldUrl(port: number): string {
    return `http://${LIVE_WORLD_HOSTNAME}:${port}/`;
}

export function bearerOf(token: string): string {
    return BEARER_PREFIX + token;
}
