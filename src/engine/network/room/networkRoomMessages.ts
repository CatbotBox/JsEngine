import type {Color} from "../../rendering/color";
import {MAX_JSON_NESTING, MAX_WRAPPED_JSON_NESTING, receivedJsonOf} from "../receivedJson";

export type NetworkRoomMemberId = number;
export type NetworkRoomColor = Color;

export interface NetworkRoomMember<Presence, Role extends string> {
    readonly id: NetworkRoomMemberId;
    readonly name: string;
    readonly color: NetworkRoomColor;
    readonly role: Role;
    readonly presence: Presence;
}

export interface NetworkRoomChatMessage {
    readonly id: number;
    readonly memberId: NetworkRoomMemberId;
    readonly name: string;
    readonly color: NetworkRoomColor;
    readonly text: string;
    readonly timeMs: number;
}

export type NetworkRoomClientMessage<Presence, Body> =
    | {readonly type: "join"; readonly roomVersion: number; readonly version: number; readonly name: string | null; readonly key: string}
    | {readonly type: "presence"; readonly presence: Presence}
    | {readonly type: "rename"; readonly name: string | null}
    | {readonly type: "chat"; readonly text: string}
    | {readonly type: "application"; readonly body: Body};

export type NetworkRoomServerMessage<Presence, Role extends string, Body, Greeting> =
    | {readonly type: "welcome"; readonly roomId: string; readonly memberId: NetworkRoomMemberId; readonly chat: readonly NetworkRoomChatMessage[]; readonly greeting: Greeting}
    | {readonly type: "members"; readonly members: readonly NetworkRoomMember<Presence, Role>[]}
    | {readonly type: "chat"; readonly message: NetworkRoomChatMessage}
    | {readonly type: "application"; readonly body: Body}
    | {readonly type: "refused"; readonly reason: string};

export type Check<T> = (value: unknown) => value is T;

export interface NetworkRoomClientChecks<Presence, Body> {
    readonly isPresence: Check<Presence>;
    readonly isBody: Check<Body>;
}

export interface NetworkRoomServerChecks<Presence, Role extends string, Body, Greeting> extends NetworkRoomClientChecks<Presence, Body> {
    readonly isRole: Check<Role>;
    readonly isGreeting: Check<Greeting>;
}

export const NETWORK_ROOM_VERSION = 1;
export const DEFAULT_CHAT_HISTORY_LENGTH = 100;

const KEY_BYTES = 16;
const HEX = 16;
const HEX_DIGITS_PER_BYTE = 2;
const SHORTEST_KEY = 16;
const LONGEST_KEY = 64;

type Fields = {readonly [key: string]: unknown};

function isFields(value: unknown): value is Fields {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isNameOrNull(value: unknown): value is string | null {
    return value === null || typeof value === "string";
}

function isKey(value: unknown): value is string {
    return typeof value === "string" && value.length >= SHORTEST_KEY && value.length <= LONGEST_KEY;
}

function isChatMessage(value: unknown): value is NetworkRoomChatMessage {
    return isFields(value) && isCount(value.id) && isCount(value.memberId) && typeof value.name === "string" && isCount(value.color) && typeof value.text === "string" && isCount(value.timeMs);
}

export function randomRoomKey(): string {
    return [...crypto.getRandomValues(new Uint8Array(KEY_BYTES))].map(byte => byte.toString(HEX).padStart(HEX_DIGITS_PER_BYTE, "0")).join("");
}

export function encodedRoomMessage(message: NetworkRoomClientMessage<unknown, unknown> | NetworkRoomServerMessage<unknown, string, unknown, unknown>): Uint8Array {
    return new TextEncoder().encode(JSON.stringify(message));
}

function decoded<T>(payload: Uint8Array, maxNesting: number, check: Check<T>): T | undefined {
    try {
        const message = receivedJsonOf(new TextDecoder().decode(payload), maxNesting);
        return check(message) ? message : undefined;
    } catch {
        return undefined;
    }
}

export function decodedClientMessage<Presence, Body>(payload: Uint8Array, checks: NetworkRoomClientChecks<Presence, Body>): NetworkRoomClientMessage<Presence, Body> | undefined {
    return decoded(payload, MAX_JSON_NESTING, (value): value is NetworkRoomClientMessage<Presence, Body> => {
        if (!isFields(value)) return false;
        switch (value.type) {
            case "join":
                return isCount(value.roomVersion) && isCount(value.version) && isNameOrNull(value.name) && isKey(value.key);
            case "presence":
                return checks.isPresence(value.presence);
            case "rename":
                return isNameOrNull(value.name);
            case "chat":
                return typeof value.text === "string";
            case "application":
                return checks.isBody(value.body);
            default:
                return false;
        }
    });
}

export function decodedServerMessage<Presence, Role extends string, Body, Greeting>(
    payload: Uint8Array,
    checks: NetworkRoomServerChecks<Presence, Role, Body, Greeting>,
): NetworkRoomServerMessage<Presence, Role, Body, Greeting> | undefined {
    const isMember = (value: unknown): boolean =>
        isFields(value) && isCount(value.id) && typeof value.name === "string" && isCount(value.color) && checks.isRole(value.role) && checks.isPresence(value.presence);
    return decoded(payload, MAX_WRAPPED_JSON_NESTING, (value): value is NetworkRoomServerMessage<Presence, Role, Body, Greeting> => {
        if (!isFields(value)) return false;
        switch (value.type) {
            case "welcome":
                return typeof value.roomId === "string" && isCount(value.memberId) && Array.isArray(value.chat) && value.chat.every(isChatMessage) && checks.isGreeting(value.greeting);
            case "members":
                return Array.isArray(value.members) && value.members.every(isMember);
            case "chat":
                return isChatMessage(value.message);
            case "application":
                return checks.isBody(value.body);
            case "refused":
                return typeof value.reason === "string";
            default:
                return false;
        }
    });
}
