import type {Entity} from "../engine/core";
import {FIRST_SCENE_ENTITY_ID} from "../engine/scene/sceneDocument";
import {isSceneViewId} from "./project/dockPanelIds";
import {isTilePlace, isTileRectangle, isTileRunList} from "./project/tileRunGuards";
import {
    EDITOR_CONSOLE_LEVELS,
    EDITOR_MESSAGE_TYPE,
    EDITOR_MODES,
    ENTITY_HANDLE_LIMIT,
    GAME_VIEW,
    MAX_FIELD_OF_VIEW_DEGREES,
    MAX_STEPS_PER_REQUEST,
    MIN_STEPS_PER_REQUEST,
    UNLISTED_RESOURCE_POLICIES,
} from "./editorProtocol";
import type {
    EditorConsoleLevel,
    EditorEvent,
    EditorEventMessage,
    EditorMode,
    EditorRequest,
    EditorRequestMessage,
    EditorResponseMessage,
    EditorView,
    EmitterPreviewAction,
} from "./editorProtocol";

const VEC3_LENGTH = 3;
const EMITTER_PREVIEW_ACTIONS: readonly EmitterPreviewAction[] = ["restart", "play", "pause", "step"];
const QUATERNION_LENGTH = 4;

type MessageFields = {readonly [key: string]: unknown};

function isRecord(value: unknown): value is MessageFields {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRequestId(value: unknown): value is number {
    return typeof value === "number" && Number.isSafeInteger(value);
}

function isEntityHandle(value: unknown): value is Entity {
    return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < ENTITY_HANDLE_LIMIT;
}

function isNullableEntityHandle(value: unknown): boolean {
    return value === null || isEntityHandle(value);
}

function isEntityList(value: unknown): boolean {
    return Array.isArray(value) && value.every(isEntityHandle);
}

function isEditorMode(value: unknown): value is EditorMode {
    return EDITOR_MODES.some(mode => mode === value);
}

function isEditorView(value: unknown): value is EditorView {
    return value === GAME_VIEW || isSceneViewId(value);
}

function isConsoleLevel(value: unknown): value is EditorConsoleLevel {
    return EDITOR_CONSOLE_LEVELS.some(level => level === value);
}

function isString(value: unknown): value is string {
    return typeof value === "string";
}

function isStringList(value: unknown): boolean {
    return Array.isArray(value) && value.every(isString);
}

function isFiniteNumber(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value);
}

function isWholeNumber(value: unknown): value is number {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isStepCount(value: unknown): boolean {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= MIN_STEPS_PER_REQUEST && value <= MAX_STEPS_PER_REQUEST;
}

function isRecordIndexList(value: unknown): boolean {
    return Array.isArray(value) && value.every(index => typeof index === "number" && Number.isSafeInteger(index) && index >= -1);
}

function isRecordId(value: unknown): boolean {
    return value === null || (typeof value === "number" && Number.isSafeInteger(value) && value >= FIRST_SCENE_ENTITY_ID);
}

function isRecordIdList(value: unknown): boolean {
    return Array.isArray(value) && value.every(isRecordId);
}

function isAssignedRecordId(value: unknown): boolean {
    return value !== null && isRecordId(value);
}

function isAssignedRecordIdList(value: unknown): boolean {
    return Array.isArray(value) && value.every(isAssignedRecordId);
}

function isNextRecordIdList(value: unknown): boolean {
    return Array.isArray(value) && value.every(next => isRecord(next) && isWholeNumber(next.sceneId) && isAssignedRecordId(next.nextRecordId));
}

function isPrefabUpdateSceneList(value: unknown): boolean {
    return Array.isArray(value) && value.every(scene => isRecord(scene) && isWholeNumber(scene.sceneId) && isAssignedRecordIdList(scene.recordIds));
}

function isFiniteTuple(value: unknown, length: number): boolean {
    return Array.isArray(value) && value.length === length && value.every(isFiniteNumber);
}

function isFieldOfViewDegrees(value: unknown): boolean {
    return isFiniteNumber(value) && value > 0 && value < MAX_FIELD_OF_VIEW_DEGREES;
}

function isAbsentOr(value: unknown, guard: (present: unknown) => boolean): boolean {
    return value === undefined || guard(value);
}

function targetsComponent(request: MessageFields): boolean {
    return isEntityHandle(request.entity) && isString(request.typeName);
}

function isFieldEdit(value: unknown): boolean {
    return isRecord(value) && targetsComponent(value) && isString(value.key) && value.value !== undefined;
}

function isComponentValues(value: unknown): boolean {
    return isRecord(value) && Object.values(value).every(isRecord);
}

function isSceneRef(value: unknown): boolean {
    return isRecord(value) && isWholeNumber(value.id) && (value.path === null || isString(value.path));
}

function isBoolean(value: unknown): boolean {
    return typeof value === "boolean";
}

function isUnlistedResources(value: unknown): boolean {
    return UNLISTED_RESOURCE_POLICIES.some(policy => policy === value);
}

export function isEditorRequest(value: unknown): value is EditorRequest {
    if (!isRecord(value)) return false;
    switch (value.op) {
        case "describeSchemas":
        case "listEntities":
        case "exportSnapshot":
        case "describeAssetTypes":
        case "getTickStats":
        case "listSettings":
        case "stopTweenPreview":
        case "startNetworkServer":
        case "getNetworkStats":
        case "listSystems":
            return true;
        case "listEntityChanges":
            return value.since === null || isWholeNumber(value.since);
        case "getSystem":
            return isString(value.name);
        case "getEntity":
        case "destroyEntity":
        case "getPrefabOverrides":
        case "getEntitySystems":
        case "applyPrefabInstance":
            return isEntityHandle(value.entity);
        case "getField":
            return targetsComponent(value) && isString(value.key);
        case "setField":
            return isFieldEdit(value);
        case "setFields":
            return Array.isArray(value.edits) && value.edits.every(isFieldEdit);
        case "paintTiles":
            return isEntityHandle(value.entity) && isTileRunList(value.runs) && isAbsentOr(value.size, isTileRectangle) && isAbsentOr(value.mostReplaced, isWholeNumber);
        case "getConnectedTiles":
            return isEntityHandle(value.entity) && isTilePlace(value);
        case "getTilePalette":
            return isEntityHandle(value.entity);
        case "addComponent":
            return targetsComponent(value) && isAbsentOr(value.values, isRecord);
        case "removeComponent":
            return targetsComponent(value);
        case "createEntity":
            return isAbsentOr(value.name, isString) && isAbsentOr(value.parent, isEntityHandle) && isAbsentOr(value.components, isComponentValues) && isAbsentOr(value.recordId, isAssignedRecordId) && isAbsentOr(value.scene, isSceneRef);
        case "setEnabled":
            return isEntityHandle(value.entity) && typeof value.enabled === "boolean";
        case "renameEntity":
            return isEntityHandle(value.entity) && (value.name === null || isString(value.name));
        case "setParent":
            return isEntityHandle(value.entity) && isNullableEntityHandle(value.parent) && isAbsentOr(value.siblingIndex, isWholeNumber) && isAbsentOr(value.scene, isSceneRef);
        case "renumberSubtree":
            return isEntityHandle(value.entity) && isAssignedRecordIdList(value.recordIds);
        case "serializeEntities":
        case "setSelection":
        case "setOthersSelection":
        case "startTweenPreview":
            return isEntityList(value.entities);
        case "controlEmitterPreview":
            return EMITTER_PREVIEW_ACTIONS.some(action => action === value.action);
        case "captureEntities":
            return Array.isArray(value.groups) && value.groups.every(isEntityList);
        case "instantiateEntities":
            return isString(value.documentText)
                && isAbsentOr(value.parent, isNullableEntityHandle)
                && isAbsentOr(value.siblingIndex, isWholeNumber)
                && isAbsentOr(value.prefabSourcePath, isString)
                && isAbsentOr(value.scene, isSceneRef)
                && isAbsentOr(value.recordIds, isRecordIdList);
        case "revertPrefabInstance":
            return isEntityHandle(value.entity) && isAbsentOr(value.paths, isStringList) && isAbsentOr(value.recordIds, isAssignedRecordIdList) && isAbsentOr(value.documentText, isString);
        case "checkPrefabInstances":
            return isString(value.sourcePath) && isString(value.documentText);
        case "updatePrefabInstances":
            return isString(value.sourcePath) && isString(value.documentText) && isAbsentOr(value.scenes, isPrefabUpdateSceneList);
        case "pickEntities":
            return isFiniteNumber(value.x) && isFiniteNumber(value.y) && isEditorView(value.view);
        case "setEditorCamera":
            return isSceneViewId(value.view)
                && isFiniteTuple(value.position, VEC3_LENGTH)
                && isFiniteTuple(value.rotation, QUATERNION_LENGTH)
                && isAbsentOr(value.fieldOfViewDegrees, isFieldOfViewDegrees);
        case "getViewInfo":
            return isEditorView(value.view) && isAbsentOr(value.entities, isEntityList);
        case "pickUiNodes":
            return isFiniteNumber(value.x) && isFiniteNumber(value.y);
        case "getUiViewInfo":
            return isAbsentOr(value.entities, isEntityList);
        case "saveScene":
            return isAbsentOr(value.scene, isSceneRef);
        case "readScene":
            return isSceneRef(value.scene);
        case "loadScene":
            return isString(value.sceneText) && isAbsentOr(value.path, isString) && isAbsentOr(value.additive, isBoolean);
        case "unloadScene":
            return isWholeNumber(value.sceneId);
        case "setActiveScene":
            return isSceneRef(value.scene);
        case "importSnapshot":
            return isString(value.documentText)
                && isEditorMode(value.mode)
                && isAbsentOr(value.editSnapshotText, isString)
                && isAbsentOr(value.editSnapshotRecords, isRecordIndexList)
                && isAbsentOr(value.gameplayTicks, isWholeNumber)
                && isAbsentOr(value.inCoopSession, isBoolean)
                && isAbsentOr(value.unlistedResources, isUnlistedResources)
                && isAbsentOr(value.recordIds, isRecordIdList)
                && isAbsentOr(value.nextRecordIds, isNextRecordIdList)
                && isAbsentOr(value.editSnapshotRecordIds, isRecordIdList);
        case "setMode":
            return isEditorMode(value.mode);
        case "step":
            return isAbsentOr(value.count, isStepCount);
        case "getResource":
        case "defaultResourceFields":
        case "removeResource":
            return isString(value.typeName);
        case "addResource":
            return isString(value.typeName) && isAbsentOr(value.fields, isRecord);
        case "reloadDataAsset":
        case "reloadPrefab":
            return isString(value.path);
        case "setResourceField":
            return isString(value.typeName) && isString(value.key) && value.value !== undefined;
        case "setBlueprintDebug":
            return isString(value.graph) && isNullableEntityHandle(value.entity) && isStringList(value.breakpoints);
        case "clearBlueprintDebug":
            return isString(value.graph);
        default:
            return false;
    }
}

function isBlueprintSource(value: unknown): boolean {
    return isRecord(value) && isString(value.graph) && isString(value.path) && (value.nodeId === null || isString(value.nodeId));
}

function isBlueprintTraceValue(value: unknown): boolean {
    return value === null || isString(value) || isBoolean(value) || typeof value === "number" || (Array.isArray(value) && value.every(each => typeof each === "number"));
}

function isBlueprintNodeTrace(value: unknown): boolean {
    return isRecord(value) && isString(value.id) && isWholeNumber(value.runs) && isRecord(value.values) && Object.values(value.values).every(isBlueprintTraceValue);
}

function isBlueprintTrace(value: MessageFields): boolean {
    const nodes = value.nodes;
    return isString(value.graph) && isWholeNumber(value.tick) && isNullableEntityHandle(value.entity)
        && Array.isArray(nodes) && nodes.every(isBlueprintNodeTrace) && isAbsentOr(value.hitBreakpoint, isString);
}

export function isEditorEvent(value: unknown): value is EditorEvent {
    if (!isRecord(value)) return false;
    switch (value.kind) {
        case "console":
            return isConsoleLevel(value.level) && isString(value.text) && isFiniteNumber(value.timeMs) && isAbsentOr(value.stack, isString) && isAbsentOr(value.blueprint, isBlueprintSource);
        case "notice":
            return (value.level === "info" || value.level === "warn") && isString(value.text);
        case "prefabsOutdated":
            return isStringList(value.sourcePaths);
        case "worldStopped":
            return isString(value.error) && isAbsentOr(value.stack, isString);
        case "modeChanged":
            return isEditorMode(value.mode) && isWholeNumber(value.gameplayTicks);
        case "gameCameraChanged":
            return isBoolean(value.present);
        case "tweenPreviewChanged":
            return isBoolean(value.previewing);
        case "emitterPreviewChanged":
            return isWholeNumber(value.emitters) && isBoolean(value.paused);
        case "blueprintTrace":
            return isBlueprintTrace(value);
        default:
            return false;
    }
}

function isEditorMessage(message: unknown): message is MessageFields {
    return isRecord(message) && message.type === EDITOR_MESSAGE_TYPE && isRequestId(message.requestId);
}

export function isEditorRequestMessage(message: unknown): message is EditorRequestMessage {
    return isEditorMessage(message) && isEditorRequest(message.request);
}

export function isEditorResponseMessage(message: unknown): message is EditorResponseMessage {
    if (!isEditorMessage(message)) return false;
    if (message.ok === true) return "result" in message;
    return message.ok === false && isString(message.error) && isAbsentOr(message.stack, isString);
}

export function isEditorEventMessage(message: unknown): message is EditorEventMessage {
    return isRecord(message) && message.type === EDITOR_MESSAGE_TYPE && !("requestId" in message) && isEditorEvent(message.event);
}

export function requestIdOfMalformedEditorRequest(message: unknown): number | undefined {
    if (!isEditorMessage(message) || "ok" in message || isEditorRequest(message.request)) return undefined;
    return message.requestId as number;
}
