import type {NetworkLinkSettings} from "../../engine/network";
import {isNestedWithin, MAX_WRAPPED_JSON_NESTING} from "../../engine/network/receivedJson";
import type {NetworkRoomColor, NetworkRoomMember, NetworkRoomMemberId} from "../../engine/network/room";
import type {SceneJsonObject, SceneJsonValue} from "../../engine/scene";
import {FIRST_SCENE_ENTITY_ID} from "../../engine/scene/sceneDocument";
import type {TileRun} from "../../engine/tileMaps/tilePainting";
import type {TileRectangle} from "../../engine/tileMaps/tileRectangle";
import {isTileRectangle, isTileRunList} from "./tileRunGuards";

export const PROJECT_SESSION_ROUTE = "session";
export const MAX_COLLAB_MESSAGE_BYTES = 16 * 1024 * 1024;
export const COLLAB_LINK_SETTINGS: NetworkLinkSettings = {maxMessageBytes: MAX_COLLAB_MESSAGE_BYTES, pingIntervalMs: 5000, timeoutMs: 30_000};
export const MAX_RECORD_ID_ALLOCATION = 4096;
export const COLLAB_PROTOCOL_VERSION = 6;
export const MAX_DISPLAY_NAME_LENGTH = 40;
export const MAX_CHAT_TEXT_LENGTH = 500;
export const MAX_SCENE_PATH_LENGTH = 1024;
export const MAX_FILE_VERSION_LENGTH = 256;
export const MAX_PRESENCE_SELECTION = 64;
export const REPLAY_FROM_THE_START = 0;
export const SESSION_EDITORS_EVENT = "editors";

export const CollabRole = {
    Editor: "editor",
    Guest: "guest",
} as const;

export type CollabRole = typeof CollabRole[keyof typeof CollabRole];

export type CollabRecordId = number;
export type CollabMemberId = NetworkRoomMemberId;
export type CollabRgb = NetworkRoomColor;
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

export interface CollabPaintTiles {
    readonly kind: "paintTiles";
    readonly target: CollabRecordId;
    readonly runs: readonly TileRun[];
    readonly size?: TileRectangle;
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
    | CollabPaintTiles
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
    readonly unsavedFiles: readonly string[];
}

export type CollabMember = NetworkRoomMember<CollabPresence, CollabRole>;

export interface CollabStampedOperation {
    readonly seq: number;
    readonly memberId: CollabMemberId;
    readonly opId: number;
    readonly path: string;
    readonly op: CollabOperation;
}

export interface CollabGreeting {
    readonly seq: number;
}

export interface CollabOperationRequest {
    readonly type: "op";
    readonly opId: number;
    readonly path: string;
    readonly op: CollabOperation;
}

export interface CollabOpenedRequest {
    readonly type: "opened";
    readonly path: string;
    readonly version: CollabFileVersion;
    readonly afterSeq: number;
}

export interface CollabSavedRequest {
    readonly type: "saved";
    readonly path: string;
    readonly version: CollabFileVersion;
    readonly throughSeq: number;
}

export interface CollabAllocateRequest {
    readonly type: "allocate";
    readonly requestId: number;
    readonly path: string;
    readonly count: number;
    readonly floor: number;
}

export type CollabRequest = CollabOperationRequest | CollabOpenedRequest | CollabSavedRequest | CollabAllocateRequest;

export interface CollabStampedOperationNews extends CollabStampedOperation {
    readonly type: "op";
}

export interface CollabSavedNews {
    readonly type: "saved";
    readonly seq: number;
    readonly memberId: CollabMemberId;
    readonly path: string;
    readonly version: CollabFileVersion;
    readonly throughSeq: number;
}

export interface CollabReplayNews {
    readonly type: "replay";
    readonly path: string;
    readonly version: CollabFileVersion;
    readonly known: boolean;
    readonly afterSeq: number;
    readonly ops: readonly CollabStampedOperation[];
    readonly complete: boolean;
}

export interface CollabReplayStaleNews {
    readonly type: "replayStale";
    readonly path: string;
    readonly version: CollabFileVersion;
}

export interface CollabAllocatedNews {
    readonly type: "allocated";
    readonly requestId: number;
    readonly first: CollabRecordId;
    readonly count: number;
}

export type CollabNews = CollabStampedOperationNews | CollabSavedNews | CollabReplayNews | CollabReplayStaleNews | CollabAllocatedNews;

export interface CollabEditorsEvent {
    readonly count: number;
    readonly shared: boolean;
}

type Fields = {readonly [key: string]: unknown};

function isFields(value: unknown): value is Fields {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
    return typeof value === "string";
}

function isDocumentText(value: unknown): value is string {
    return typeof value === "string" && isNestedWithin(value, MAX_WRAPPED_JSON_NESTING);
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
        case "paintTiles":
            return isCollabRecordId(value.target) && isTileRunList(value.runs) && (value.size === undefined || isTileRectangle(value.size));
        case "rename":
            return isCollabRecordId(value.target) && isNullableString(value.name);
        case "setEnabled":
            return isCollabRecordId(value.target) && typeof value.enabled === "boolean";
        case "addComponent":
            return isCollabRecordId(value.target) && isString(value.typeName) && isFields(value.values);
        case "removeComponent":
            return isCollabRecordId(value.target) && isString(value.typeName);
        case "instantiate":
            return isDocumentText(value.documentText) && Array.isArray(value.recordIds) && value.recordIds.every(isCollabRecordId)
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
            return isString(value.sourcePath) && isDocumentText(value.documentText) && isRecordIds(value.recordIds);
        case "revertPrefab":
            return isCollabRecordId(value.target) && isNullableStrings(value.paths) && isDocumentText(value.documentText) && isRecordIds(value.recordIds);
        default:
            return false;
    }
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
    return isFields(value) && isNullableString(value.activeScene) && Array.isArray(value.selection) && value.selection.every(isRecordRef)
        && Array.isArray(value.unsavedFiles) && value.unsavedFiles.every(isString);
}

export function isCollabRole(value: unknown): value is CollabRole {
    return value === CollabRole.Editor || value === CollabRole.Guest;
}

function isScenePath(value: unknown): value is string {
    return isString(value) && value.length <= MAX_SCENE_PATH_LENGTH;
}

function isFileVersion(value: unknown): value is CollabFileVersion {
    return isString(value) && value.length <= MAX_FILE_VERSION_LENGTH;
}

export function isCollabRequest(value: unknown): value is CollabRequest {
    if (!isFields(value) || !isScenePath(value.path)) return false;
    switch (value.type) {
        case "op":
            return isCount(value.opId) && isCollabOperation(value.op);
        case "opened":
            return isFileVersion(value.version) && isCount(value.afterSeq);
        case "saved":
            return isFileVersion(value.version) && isCount(value.throughSeq);
        case "allocate":
            return isCount(value.requestId) && isCount(value.count) && isCount(value.floor);
        default:
            return false;
    }
}

function isStampedOperation(value: unknown): value is CollabStampedOperation {
    return isFields(value) && isCount(value.seq) && isCount(value.memberId) && isCount(value.opId) && isString(value.path) && isCollabOperation(value.op);
}

export function isCollabGreeting(value: unknown): value is CollabGreeting {
    return isFields(value) && isCount(value.seq);
}

export function isCollabNews(value: unknown): value is CollabNews {
    if (!isFields(value)) return false;
    switch (value.type) {
        case "op":
            return isStampedOperation(value);
        case "saved":
            return isCount(value.seq) && isCount(value.memberId) && isString(value.path) && isString(value.version) && isCount(value.throughSeq);
        case "replay":
            return isString(value.path) && isString(value.version) && typeof value.known === "boolean" && isCount(value.afterSeq)
                && Array.isArray(value.ops) && value.ops.every(isStampedOperation) && typeof value.complete === "boolean";
        case "replayStale":
            return isString(value.path) && isString(value.version);
        case "allocated":
            return isCount(value.requestId) && isCollabRecordId(value.first) && isCount(value.count);
        default:
            return false;
    }
}
