import {isCollabRole} from "./collabProtocol";
import type {CollabRole} from "./collabProtocol";

export const PROJECT_SHARING_ROUTE = "sharing";
export const PROJECT_EVENT_SHARING_CHANGED = "sharing-changed";
export const PROJECT_EVENT_SHARING_ENDED = "sharing-ended";
export const SHARING_ENDED = "the owner stopped sharing this project";
export const OWNER_KEY_HEADER = "X-JsEngine-Owner-Key";

export const ShareReach = {
    ThisComputer: "thisComputer",
    PrivateNetwork: "privateNetwork",
    Internet: "internet",
} as const;

export type ShareReach = typeof ShareReach[keyof typeof ShareReach];

export interface ShareAddress {
    readonly host: string;
    readonly interfaceNameOrNull: string | null;
    readonly reach: ShareReach;
}

export interface ShownPairingCode {
    readonly code: string;
    readonly expiresAtMs: number;
}

export interface SharingVisitor {
    readonly name: string;
    readonly role: CollabRole;
    readonly unsavedFiles: readonly string[];
}

export interface RunningSharingState {
    readonly projectId: string;
    readonly projectName: string;
    readonly startedAtMs: number;
    readonly pageUrls: readonly string[];
    readonly editorCode: ShownPairingCode;
    readonly guestCode: ShownPairingCode;
    readonly visitors: readonly SharingVisitor[];
}

export interface SharingState {
    readonly addresses: readonly ShareAddress[];
    readonly buildsAllowed: boolean;
    readonly encrypted: boolean;
    readonly runningOrNull: RunningSharingState | null;
}

export type SharingRequest =
    | {readonly action: "start"; readonly projectId: string}
    | {readonly action: "stop"}
    | {readonly action: "replaceCodes"};

const SHARE_REACHES: ReadonlySet<unknown> = new Set(Object.values(ShareReach));
const ACTIONS_WITHOUT_A_PROJECT: ReadonlySet<unknown> = new Set(["stop", "replaceCodes"]);

export const SHARING_REQUEST_PROBLEM = `the request body must be {"action": "start", "projectId": "<id>"}, {"action": "stop"} or {"action": "replaceCodes"}`;

type Fields = {readonly [key: string]: unknown};

function isObject(value: unknown): value is Fields {
    return typeof value === "object" && value !== null;
}

function isAddress(value: unknown): value is ShareAddress {
    return isObject(value) && typeof value.host === "string" && (value.interfaceNameOrNull === null || typeof value.interfaceNameOrNull === "string") && SHARE_REACHES.has(value.reach);
}

function isCode(value: unknown): value is ShownPairingCode {
    return isObject(value) && typeof value.code === "string" && typeof value.expiresAtMs === "number";
}

function isTextList(value: unknown): value is readonly string[] {
    return Array.isArray(value) && value.every(each => typeof each === "string");
}

function isVisitor(value: unknown): value is SharingVisitor {
    return isObject(value) && typeof value.name === "string" && isCollabRole(value.role) && isTextList(value.unsavedFiles);
}

function isRunning(value: unknown): value is RunningSharingState {
    return isObject(value) && typeof value.projectId === "string" && typeof value.projectName === "string" && typeof value.startedAtMs === "number"
        && isTextList(value.pageUrls) && isCode(value.editorCode) && isCode(value.guestCode) && Array.isArray(value.visitors) && value.visitors.every(isVisitor);
}

export function isSharingState(value: unknown): value is SharingState {
    return isObject(value) && Array.isArray(value.addresses) && value.addresses.every(isAddress) && typeof value.buildsAllowed === "boolean"
        && typeof value.encrypted === "boolean" && (value.runningOrNull === null || isRunning(value.runningOrNull));
}

export function isSharingRequest(value: unknown): value is SharingRequest {
    if (!isObject(value)) return false;
    return value.action === "start" ? typeof value.projectId === "string" : ACTIONS_WITHOUT_A_PROJECT.has(value.action);
}
