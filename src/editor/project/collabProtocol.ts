import type {SceneJsonObject, SceneJsonValue} from "../../engine/scene";
import {FIRST_SCENE_ENTITY_ID} from "../../engine/scene/sceneDocument";

export const PROJECT_SESSION_ROUTE = "session";
export const SESSION_MEMBER_QUERY_PARAMETER = "member";
export const SESSION_MEMBER_EVENT = "member";
export const SESSION_MESSAGE_EVENT = "message";
export const MAX_COLLAB_MESSAGE_BYTES = 16 * 1024 * 1024;
export const MAX_RECORD_ID_ALLOCATION = 4096;
export const COLLAB_PROTOCOL_VERSION = 3;
export const MAX_DISPLAY_NAME_LENGTH = 40;
export const MAX_CHAT_TEXT_LENGTH = 500;
export const CHAT_HISTORY_LENGTH = 100;
export const SESSION_EDITORS_EVENT = "editors";

export const CollabRole = {
    Editor: "editor",
    Guest: "guest",
} as const;

export type CollabRole = typeof CollabRole[keyof typeof CollabRole];

const RED = 0xE5484D;
const GREEN = 0x30A46C;
const BLUE = 0x0090FF;
const ORANGE = 0xF76B15;
const PURPLE = 0x8E4EC6;
const TEAL = 0x12A594;
const PINK = 0xD6409F;
const AMBER = 0xFFB224;

export const COLLAB_MEMBER_COLORS: readonly CollabRgb[] = [BLUE, ORANGE, GREEN, PURPLE, RED, TEAL, PINK, AMBER];

export type CollabRecordId = number;
export type CollabMemberId = number;
export type CollabRgb = number;
export type CollabFileVersion = string;

export interface CollabRecordRef {
    readonly path: string;
    readonly recordId: CollabRecordId;
}

export interface CollabFieldEdit {
    readonly target: CollabRecordId;
    readonly typeName: string;
    readonly key: string;
    readonly value: SceneJsonValue;
}

export type CollabTransformValues = {readonly [typeName: string]: SceneJsonObject | null};

export interface CollabSetFields {
    readonly kind: "setFields";
    readonly edits: readonly CollabFieldEdit[];
}

export interface CollabRename {
    readonly kind: "rename";
    readonly target: CollabRecordId;
    readonly name: string | null;
}

export interface CollabSetEnabled {
    readonly kind: "setEnabled";
    readonly target: CollabRecordId;
    readonly enabled: boolean;
}

export interface CollabAddComponent {
    readonly kind: "addComponent";
    readonly target: CollabRecordId;
    readonly typeName: string;
    readonly values: SceneJsonObject;
}

export interface CollabRemoveComponent {
    readonly kind: "removeComponent";
    readonly target: CollabRecordId;
    readonly typeName: string;
}

export interface CollabInstantiate {
    readonly kind: "instantiate";
    readonly documentText: string;
    readonly recordIds: readonly CollabRecordId[];
    readonly parent: CollabRecordId | null;
    readonly after: CollabRecordId | null;
    readonly prefabSourcePath: string | null;
}

export interface CollabDestroy {
    readonly kind: "destroy";
    readonly target: CollabRecordId;
}

export interface CollabReparent {
    readonly kind: "reparent";
    readonly target: CollabRecordId;
    readonly parent: CollabRecordId | null;
    readonly after: CollabRecordId | null;
    readonly transform: CollabTransformValues;
}

export interface CollabMoveToScene {
    readonly kind: "moveToScene";
    readonly target: CollabRecordId;
    readonly scene: string;
    readonly parent: CollabRecordId | null;
    readonly after: CollabRecordId | null;
    readonly recordIds: readonly CollabRecordId[];
    readonly transform: CollabTransformValues;
}

export interface CollabSetResource {
    readonly kind: "setResource";
    readonly typeName: string;
    readonly key: string;
    readonly value: SceneJsonValue;
}

export interface CollabAddResource {
    readonly kind: "addResource";
    readonly typeName: string;
    readonly fields: SceneJsonObject;
}

export interface CollabRemoveResource {
    readonly kind: "removeResource";
    readonly typeName: string;
}

export interface CollabUpdatePrefab {
    readonly kind: "updatePrefab";
    readonly sourcePath: string;
    readonly documentText: string;
    readonly recordIds: readonly CollabRecordId[];
}

export interface CollabRevertPrefab {
    readonly kind: "revertPrefab";
    readonly target: CollabRecordId;
    readonly paths: readonly string[] | null;
    readonly documentText: string;
    readonly recordIds: readonly CollabRecordId[];
}

export type CollabOperation =
    | CollabSetFields
    | CollabRename
    | CollabSetEnabled
    | CollabAddComponent
    | CollabRemoveComponent
    | CollabInstantiate
    | CollabDestroy
    | CollabReparent
    | CollabMoveToScene
    | CollabSetResource
    | CollabAddResource
    | CollabRemoveResource
    | CollabUpdatePrefab
    | CollabRevertPrefab;

export type CollabFieldOperation = CollabSetFields | CollabRename | CollabSetEnabled | CollabSetResource;

export interface CollabPresence {
    readonly activeScene: string | null;
    readonly selection: readonly CollabRecordRef[];
}

export interface CollabMember extends CollabPresence {
    readonly id: CollabMemberId;
    readonly name: string;
    readonly color: CollabRgb;
    readonly role: CollabRole;
}

export interface CollabChatMessage {
    readonly id: number;
    readonly memberId: CollabMemberId;
    readonly name: string;
    readonly color: CollabRgb;
    readonly text: string;
    readonly timeMs: number;
}

export interface CollabStampedOperation {
    readonly seq: number;
    readonly memberId: CollabMemberId;
    readonly opId: number;
    readonly path: string;
    readonly op: CollabOperation;
}

export interface CollabJoinMessage {
    readonly type: "join";
    readonly version: number;
    readonly name: string | null;
}

export interface CollabPresenceMessage {
    readonly type: "presence";
    readonly presence: CollabPresence;
}

export interface CollabOperationMessage {
    readonly type: "op";
    readonly opId: number;
    readonly path: string;
    readonly op: CollabOperation;
}

export interface CollabOpenedMessage {
    readonly type: "opened";
    readonly path: string;
    readonly version: CollabFileVersion;
}

export interface CollabSavedMessage {
    readonly type: "saved";
    readonly path: string;
    readonly version: CollabFileVersion;
    readonly throughSeq: number;
}

export interface CollabRenameMessage {
    readonly type: "rename";
    readonly name: string | null;
}

export interface CollabChatSendMessage {
    readonly type: "chat";
    readonly text: string;
}

export interface CollabAllocateMessage {
    readonly type: "allocate";
    readonly requestId: number;
    readonly path: string;
    readonly count: number;
    readonly floor: number;
}

export type CollabClientMessage =
    | CollabJoinMessage
    | CollabPresenceMessage
    | CollabOperationMessage
    | CollabOpenedMessage
    | CollabSavedMessage
    | CollabAllocateMessage
    | CollabRenameMessage
    | CollabChatSendMessage;

export interface CollabWelcomeMessage {
    readonly type: "welcome";
    readonly memberId: CollabMemberId;
    readonly seq: number;
    readonly chat: readonly CollabChatMessage[];
}

export interface CollabMembersMessage {
    readonly type: "members";
    readonly members: readonly CollabMember[];
}

export interface CollabStampedOperationMessage extends CollabStampedOperation {
    readonly type: "op";
}

export interface CollabStampedSavedMessage {
    readonly type: "saved";
    readonly seq: number;
    readonly memberId: CollabMemberId;
    readonly path: string;
    readonly version: CollabFileVersion;
    readonly throughSeq: number;
}

export interface CollabReplayMessage {
    readonly type: "replay";
    readonly path: string;
    readonly ops: readonly CollabStampedOperation[];
}

export interface CollabReplayStaleMessage {
    readonly type: "replayStale";
    readonly path: string;
}

export interface CollabReplayUnknownMessage {
    readonly type: "replayUnknown";
    readonly path: string;
    readonly ops: readonly CollabStampedOperation[];
}

export interface CollabAllocatedMessage {
    readonly type: "allocated";
    readonly requestId: number;
    readonly first: CollabRecordId;
    readonly count: number;
}

export interface CollabEditorsEvent {
    readonly count: number;
    readonly shared: boolean;
}

export interface CollabRefusedMessage {
    readonly type: "refused";
    readonly reason: string;
}

export interface CollabChatReceivedMessage {
    readonly type: "chat";
    readonly message: CollabChatMessage;
}

export type CollabServerMessage =
    | CollabWelcomeMessage
    | CollabMembersMessage
    | CollabStampedOperationMessage
    | CollabStampedSavedMessage
    | CollabReplayMessage
    | CollabReplayStaleMessage
    | CollabReplayUnknownMessage
    | CollabAllocatedMessage
    | CollabRefusedMessage
    | CollabChatReceivedMessage;

type Fields = {readonly [key: string]: unknown};

function isFields(value: unknown): value is Fields {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
    return typeof value === "string";
}

function isNullableString(value: unknown): value is string | null {
    return value === null || typeof value === "string";
}

function isCount(value: unknown): value is number {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function isCollabRecordId(value: unknown): value is CollabRecordId {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= FIRST_SCENE_ENTITY_ID;
}

function isNullableRecordId(value: unknown): value is CollabRecordId | null {
    return value === null || isCollabRecordId(value);
}

function isRecordIds(value: unknown): value is readonly CollabRecordId[] {
    return Array.isArray(value) && value.every(isCollabRecordId);
}

function isNullableStrings(value: unknown): value is readonly string[] | null {
    return value === null || (Array.isArray(value) && value.every(isString));
}

function isFieldEdit(value: unknown): value is CollabFieldEdit {
    return isFields(value) && isCollabRecordId(value.target) && isString(value.typeName) && isString(value.key) && value.value !== undefined;
}

function isTransformValues(value: unknown): value is CollabTransformValues {
    return isFields(value) && Object.values(value).every(fields => fields === null || isFields(fields));
}

export function isCollabOperation(value: unknown): value is CollabOperation {
    if (!isFields(value)) return false;
    switch (value.kind) {
        case "setFields":
            return Array.isArray(value.edits) && value.edits.every(isFieldEdit);
        case "rename":
            return isCollabRecordId(value.target) && isNullableString(value.name);
        case "setEnabled":
            return isCollabRecordId(value.target) && typeof value.enabled === "boolean";
        case "addComponent":
            return isCollabRecordId(value.target) && isString(value.typeName) && isFields(value.values);
        case "removeComponent":
            return isCollabRecordId(value.target) && isString(value.typeName);
        case "instantiate":
            return isString(value.documentText) && Array.isArray(value.recordIds) && value.recordIds.every(isCollabRecordId)
                && isNullableRecordId(value.parent) && isNullableRecordId(value.after) && isNullableString(value.prefabSourcePath);
        case "destroy":
            return isCollabRecordId(value.target);
        case "reparent":
            return isCollabRecordId(value.target) && isNullableRecordId(value.parent) && isNullableRecordId(value.after) && isTransformValues(value.transform);
        case "moveToScene":
            return isCollabRecordId(value.target) && isString(value.scene) && isNullableRecordId(value.parent) && isNullableRecordId(value.after)
                && isRecordIds(value.recordIds) && isTransformValues(value.transform);
        case "setResource":
            return isString(value.typeName) && isString(value.key) && value.value !== undefined;
        case "addResource":
            return isString(value.typeName) && isFields(value.fields);
        case "removeResource":
            return isString(value.typeName);
        case "updatePrefab":
            return isString(value.sourcePath) && isString(value.documentText) && isRecordIds(value.recordIds);
        case "revertPrefab":
            return isCollabRecordId(value.target) && isNullableStrings(value.paths) && isString(value.documentText) && isRecordIds(value.recordIds);
        default:
            return false;
    }
}

export function sendableChatText(text: string): string | undefined {
    const trimmed = text.trim().slice(0, MAX_CHAT_TEXT_LENGTH).trim();
    return trimmed.length === 0 ? undefined : trimmed;
}

export function isCollabFieldOperation(op: CollabOperation): op is CollabFieldOperation {
    return op.kind === "setFields" || op.kind === "rename" || op.kind === "setEnabled" || op.kind === "setResource";
}

export function isCollabEditorsEvent(value: unknown): value is CollabEditorsEvent {
    return isFields(value) && isCount(value.count) && typeof value.shared === "boolean";
}

function isRecordRef(value: unknown): value is CollabRecordRef {
    return isFields(value) && isString(value.path) && isCollabRecordId(value.recordId);
}

export function isCollabPresence(value: unknown): value is CollabPresence {
    return isFields(value) && isNullableString(value.activeScene) && Array.isArray(value.selection) && value.selection.every(isRecordRef);
}

export function isCollabClientMessage(value: unknown): value is CollabClientMessage {
    if (!isFields(value)) return false;
    switch (value.type) {
        case "join":
            return isCount(value.version) && isNullableString(value.name);
        case "presence":
            return isCollabPresence(value.presence);
        case "op":
            return isCount(value.opId) && isString(value.path) && isCollabOperation(value.op);
        case "opened":
            return isString(value.path) && isString(value.version);
        case "saved":
            return isString(value.path) && isString(value.version) && isCount(value.throughSeq);
        case "allocate":
            return isCount(value.requestId) && isString(value.path) && isCount(value.count) && isCount(value.floor);
        case "rename":
            return isNullableString(value.name);
        case "chat":
            return isString(value.text);
        default:
            return false;
    }
}

function isStampedOperation(value: unknown): value is CollabStampedOperation {
    return isFields(value) && isCount(value.seq) && isCount(value.memberId) && isCount(value.opId) && isString(value.path) && isCollabOperation(value.op);
}

function isCollabRole(value: unknown): value is CollabRole {
    return value === CollabRole.Editor || value === CollabRole.Guest;
}

function isMember(value: unknown): value is CollabMember {
    return isFields(value) && isCount(value.id) && isString(value.name) && isCount(value.color) && isCollabRole(value.role) && isCollabPresence(value);
}

function isChatMessage(value: unknown): value is CollabChatMessage {
    return isFields(value) && isCount(value.id) && isCount(value.memberId) && isString(value.name) && isCount(value.color) && isString(value.text) && isCount(value.timeMs);
}

export function isCollabServerMessage(value: unknown): value is CollabServerMessage {
    if (!isFields(value)) return false;
    switch (value.type) {
        case "welcome":
            return isCount(value.memberId) && isCount(value.seq) && Array.isArray(value.chat) && value.chat.every(isChatMessage);
        case "members":
            return Array.isArray(value.members) && value.members.every(isMember);
        case "op":
            return isStampedOperation(value);
        case "saved":
            return isCount(value.seq) && isCount(value.memberId) && isString(value.path) && isString(value.version) && isCount(value.throughSeq);
        case "replay":
        case "replayUnknown":
            return isString(value.path) && Array.isArray(value.ops) && value.ops.every(isStampedOperation);
        case "replayStale":
            return isString(value.path);
        case "allocated":
            return isCount(value.requestId) && isCollabRecordId(value.first) && isCount(value.count);
        case "refused":
            return isString(value.reason);
        case "chat":
            return isChatMessage(value.message);
        default:
            return false;
    }
}

export function encodeCollabMessage(message: CollabClientMessage | CollabServerMessage): string {
    return JSON.stringify(message);
}

export function decodeCollabMessage(text: string): unknown {
    try {
        return JSON.parse(text) as unknown;
    } catch {
        return undefined;
    }
}
