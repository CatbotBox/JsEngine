import type {Entity} from "../engine/core";
import type {ComponentPersistence, NumberFieldOptions, PlainFieldKind, SceneJsonObject, SceneJsonValue, SceneLoadReport, SceneSaveReport} from "../engine/scene";
import type {PaintedTiles, TileRun} from "../engine/tileMaps/tilePainting";
import type {ConnectedTiles, TilePlace} from "../engine/tileMaps/tileSpans";
import {GAME_VIEW_ID} from "./project/dockPanelIds";
import type {EditorViewportId, SceneViewId, UiViewId} from "./project/dockPanelIds";

export const EDITOR_MESSAGE_TYPE = "jsengine-editor";

// Handles are 32-bit (20-bit index, 12-bit generation); anything at or above 2^32 is not a handle.
export const ENTITY_HANDLE_LIMIT = 2 ** 32;

export const MAX_FIELD_OF_VIEW_DEGREES = 180;

export const MIN_STEPS_PER_REQUEST = 1;

export const MAX_STEPS_PER_REQUEST = 10_000;

export type EditorMode = "edit" | "play" | "paused";

export const EDITOR_MODES: readonly EditorMode[] = ["edit", "play", "paused"];

export type EditorView = EditorViewportId;

export const GAME_VIEW = GAME_VIEW_ID;

export type EditorProjection = "orthographic" | "perspective";

export type EditorConsoleLevel = "log" | "info" | "warn" | "error" | "debug";

export const EDITOR_CONSOLE_LEVELS: readonly EditorConsoleLevel[] = ["log", "info", "warn", "error", "debug"];

export type EditorVec3 = readonly [number, number, number];

export type EditorQuaternion = readonly [number, number, number, number];

export type EditorComponentValues = {readonly [typeName: string]: SceneJsonObject};

export type UnlistedResources = "keep" | "reset";

export const UNLISTED_RESOURCE_POLICIES: readonly UnlistedResources[] = ["keep", "reset"];

export type EditorRecordId = number | null;

export interface EditorRecordRef {
    readonly sceneId: number;
    readonly recordId: number;
}

export interface DescribeSchemasRequest {
    readonly op: "describeSchemas";
}

export interface ListEntitiesRequest {
    readonly op: "listEntities";
}

export interface ListEntityChangesRequest {
    readonly op: "listEntityChanges";
    readonly since: number | null;
}

export interface GetEntityRequest {
    readonly op: "getEntity";
    readonly entity: Entity;
}

export interface GetFieldRequest {
    readonly op: "getField";
    readonly entity: Entity;
    readonly typeName: string;
    readonly key: string;
}

export interface SetFieldRequest {
    readonly op: "setField";
    readonly entity: Entity;
    readonly typeName: string;
    readonly key: string;
    readonly value: SceneJsonValue;
}

export interface EditorFieldEdit {
    readonly entity: Entity;
    readonly typeName: string;
    readonly key: string;
    readonly value: SceneJsonValue;
}

export interface SetFieldsRequest {
    readonly op: "setFields";
    readonly edits: readonly EditorFieldEdit[];
}

export interface PaintTilesRequest {
    readonly op: "paintTiles";
    readonly entity: Entity;
    readonly runs: readonly TileRun[];
    readonly mostReplaced?: number;
}

export interface GetConnectedTilesRequest extends TilePlace {
    readonly op: "getConnectedTiles";
    readonly entity: Entity;
}

export interface GetTilePaletteRequest {
    readonly op: "getTilePalette";
    readonly entity: Entity;
}

export interface AddComponentRequest {
    readonly op: "addComponent";
    readonly entity: Entity;
    readonly typeName: string;
    readonly values?: SceneJsonObject;
}

export interface RemoveComponentRequest {
    readonly op: "removeComponent";
    readonly entity: Entity;
    readonly typeName: string;
}

export interface CreateEntityRequest {
    readonly op: "createEntity";
    readonly name?: string;
    readonly parent?: Entity;
    readonly components?: EditorComponentValues;
    readonly recordId?: number;
    readonly scene?: EditorSceneRef;
}

export interface DestroyEntityRequest {
    readonly op: "destroyEntity";
    readonly entity: Entity;
}

export interface SetEnabledRequest {
    readonly op: "setEnabled";
    readonly entity: Entity;
    readonly enabled: boolean;
}

export interface RenameEntityRequest {
    readonly op: "renameEntity";
    readonly entity: Entity;
    readonly name: string | null;
}

export interface SetParentRequest {
    readonly op: "setParent";
    readonly entity: Entity;
    readonly parent: Entity | null;
    readonly siblingIndex?: number;
    readonly scene?: EditorSceneRef;
}

export interface RenumberSubtreeRequest {
    readonly op: "renumberSubtree";
    readonly entity: Entity;
    readonly recordIds: readonly number[];
}

export interface SerializeEntitiesRequest {
    readonly op: "serializeEntities";
    readonly entities: readonly Entity[];
}

export interface CaptureEntitiesRequest {
    readonly op: "captureEntities";
    readonly groups: readonly (readonly Entity[])[];
}

export interface EditorSceneRef {
    readonly id: number;
    readonly path: string | null;
}

export interface InstantiateEntitiesRequest {
    readonly op: "instantiateEntities";
    readonly documentText: string;
    readonly parent?: Entity | null;
    readonly siblingIndex?: number;
    readonly prefabSourcePath?: string;
    readonly scene?: EditorSceneRef;
    readonly recordIds?: readonly EditorRecordId[];
}

export interface GetPrefabOverridesRequest {
    readonly op: "getPrefabOverrides";
    readonly entity: Entity;
}

export interface GetEntitySystemsRequest {
    readonly op: "getEntitySystems";
    readonly entity: Entity;
}

export interface ListSystemsRequest {
    readonly op: "listSystems";
}

export interface GetSystemRequest {
    readonly op: "getSystem";
    readonly name: string;
}

export interface RevertPrefabInstanceRequest {
    readonly op: "revertPrefabInstance";
    readonly entity: Entity;
    readonly paths?: readonly string[];
    readonly recordIds?: readonly number[];
    readonly documentText?: string;
}

export interface ApplyPrefabInstanceRequest {
    readonly op: "applyPrefabInstance";
    readonly entity: Entity;
}

export interface PrefabUpdateScene {
    readonly sceneId: number;
    readonly recordIds: readonly number[];
}

export interface CheckPrefabInstancesRequest {
    readonly op: "checkPrefabInstances";
    readonly sourcePath: string;
    readonly documentText: string;
}

export interface UpdatePrefabInstancesRequest {
    readonly op: "updatePrefabInstances";
    readonly sourcePath: string;
    readonly documentText: string;
    readonly scenes?: readonly PrefabUpdateScene[];
}

export interface PickEntitiesRequest {
    readonly op: "pickEntities";
    readonly x: number;
    readonly y: number;
    readonly view: EditorView;
}

export interface SetEditorCameraRequest {
    readonly op: "setEditorCamera";
    readonly view: SceneViewId;
    readonly position: EditorVec3;
    readonly rotation: EditorQuaternion;
    readonly fieldOfViewDegrees?: number;
}

export interface GetViewInfoRequest {
    readonly op: "getViewInfo";
    readonly view: EditorView;
    readonly entities?: readonly Entity[];
}

export interface PickUiNodesRequest {
    readonly op: "pickUiNodes";
    readonly x: number;
    readonly y: number;
}

export interface GetUiViewInfoRequest {
    readonly op: "getUiViewInfo";
    readonly entities?: readonly Entity[];
}

export interface SetSelectionRequest {
    readonly op: "setSelection";
    readonly entities: readonly Entity[];
}

export interface SetOthersSelectionRequest {
    readonly op: "setOthersSelection";
    readonly entities: readonly Entity[];
}

export interface SaveSceneRequest {
    readonly op: "saveScene";
    readonly scene?: EditorSceneRef;
}

export interface ReadSceneRequest {
    readonly op: "readScene";
    readonly scene: EditorSceneRef;
}

export interface LoadSceneRequest {
    readonly op: "loadScene";
    readonly sceneText: string;
    readonly path?: string;
    readonly additive?: boolean;
}

export interface UnloadSceneRequest {
    readonly op: "unloadScene";
    readonly sceneId: number;
}

export interface SetActiveSceneRequest {
    readonly op: "setActiveScene";
    readonly scene: EditorSceneRef;
}

export interface ExportSnapshotRequest {
    readonly op: "exportSnapshot";
}

export interface ImportSnapshotRequest {
    readonly op: "importSnapshot";
    readonly documentText: string;
    readonly editSnapshotText?: string;
    readonly editSnapshotRecords?: readonly number[];
    readonly mode: EditorMode;
    readonly gameplayTicks?: number;
    readonly inCoopSession?: boolean;
    readonly unlistedResources?: UnlistedResources;
    readonly recordIds?: readonly EditorRecordId[];
    readonly nextRecordIds?: readonly EditorNextRecordId[];
    readonly editSnapshotRecordIds?: readonly EditorRecordId[];
}

export interface SetModeRequest {
    readonly op: "setMode";
    readonly mode: EditorMode;
}

export interface StepRequest {
    readonly op: "step";
    readonly count?: number;
}

export interface DescribeAssetTypesRequest {
    readonly op: "describeAssetTypes";
}

export interface GetTickStatsRequest {
    readonly op: "getTickStats";
}

export interface GetResourceRequest {
    readonly op: "getResource";
    readonly typeName: string;
}

export interface SetResourceFieldRequest {
    readonly op: "setResourceField";
    readonly typeName: string;
    readonly key: string;
    readonly value: SceneJsonValue;
}

export interface AddResourceRequest {
    readonly op: "addResource";
    readonly typeName: string;
    readonly fields?: SceneJsonObject;
}

export interface RemoveResourceRequest {
    readonly op: "removeResource";
    readonly typeName: string;
}

export interface ListSettingsRequest {
    readonly op: "listSettings";
}

export interface ReloadDataAssetRequest {
    readonly op: "reloadDataAsset";
    readonly path: string;
}

export interface ReloadPrefabRequest {
    readonly op: "reloadPrefab";
    readonly path: string;
}

export interface DefaultComponentFieldsRequest {
    readonly op: "defaultComponentFields";
    readonly typeName: string;
}

export interface DefaultResourceFieldsRequest {
    readonly op: "defaultResourceFields";
    readonly typeName: string;
}

export interface StartTweenPreviewRequest {
    readonly op: "startTweenPreview";
    readonly entities: readonly Entity[];
}

export interface StopTweenPreviewRequest {
    readonly op: "stopTweenPreview";
}

export type EmitterPreviewAction = "restart" | "play" | "pause" | "step";

export interface ControlEmitterPreviewRequest {
    readonly op: "controlEmitterPreview";
    readonly action: EmitterPreviewAction;
}

export interface StartNetworkServerRequest {
    readonly op: "startNetworkServer";
}

export interface GetNetworkStatsRequest {
    readonly op: "getNetworkStats";
}

export interface SetBlueprintDebugRequest {
    readonly op: "setBlueprintDebug";
    readonly graph: string;
    readonly entity: Entity | null;
    readonly breakpoints: readonly string[];
}

export interface ClearBlueprintDebugRequest {
    readonly op: "clearBlueprintDebug";
    readonly graph: string;
}

export type EditorRequest =
    | DescribeSchemasRequest
    | ListEntitiesRequest
    | ListEntityChangesRequest
    | GetEntityRequest
    | GetFieldRequest
    | SetFieldRequest
    | SetFieldsRequest
    | PaintTilesRequest
    | GetConnectedTilesRequest
    | GetTilePaletteRequest
    | AddComponentRequest
    | RemoveComponentRequest
    | CreateEntityRequest
    | DestroyEntityRequest
    | SetEnabledRequest
    | RenameEntityRequest
    | SetParentRequest
    | RenumberSubtreeRequest
    | SerializeEntitiesRequest
    | CaptureEntitiesRequest
    | InstantiateEntitiesRequest
    | GetPrefabOverridesRequest
    | GetEntitySystemsRequest
    | ListSystemsRequest
    | GetSystemRequest
    | RevertPrefabInstanceRequest
    | ApplyPrefabInstanceRequest
    | CheckPrefabInstancesRequest
    | UpdatePrefabInstancesRequest
    | PickEntitiesRequest
    | SetEditorCameraRequest
    | GetViewInfoRequest
    | PickUiNodesRequest
    | GetUiViewInfoRequest
    | SetSelectionRequest
    | SetOthersSelectionRequest
    | SaveSceneRequest
    | ReadSceneRequest
    | LoadSceneRequest
    | UnloadSceneRequest
    | SetActiveSceneRequest
    | ExportSnapshotRequest
    | ImportSnapshotRequest
    | SetModeRequest
    | StepRequest
    | DescribeAssetTypesRequest
    | GetTickStatsRequest
    | GetResourceRequest
    | SetResourceFieldRequest
    | AddResourceRequest
    | RemoveResourceRequest
    | ListSettingsRequest
    | ReloadDataAssetRequest
    | ReloadPrefabRequest
    | DefaultComponentFieldsRequest
    | DefaultResourceFieldsRequest
    | StartTweenPreviewRequest
    | StopTweenPreviewRequest
    | ControlEmitterPreviewRequest
    | StartNetworkServerRequest
    | GetNetworkStatsRequest
    | SetBlueprintDebugRequest
    | ClearBlueprintDebugRequest;

export type EditorOp = EditorRequest["op"];

export interface NumberFieldDescription {
    readonly kind: "number" | "integer";
    readonly nullable?: boolean;
    readonly uncapped?: boolean;
    readonly typeName?: string;
    readonly options?: NumberFieldOptions;
}

export interface PlainFieldDescription {
    readonly kind: PlainFieldKind;
}

export interface StringFieldDescription {
    readonly kind: "string";
    readonly nullable: boolean;
    readonly typeName?: string;
}

export interface EntityFieldDescription {
    readonly kind: "entity";
    readonly nullable: boolean;
}

export interface EnumFieldDescription {
    readonly kind: "enum";
    readonly enumNames: readonly string[];
    readonly typeName?: string;
}

export interface AssetFieldDescription {
    readonly kind: "asset";
    readonly assetType: string;
    readonly defaultPath?: string;
    readonly editableStruct?: StructFieldDescription;
}

export interface ListFieldDescription {
    readonly kind: "list";
    readonly element: EditorFieldTypeDescription;
    readonly elementDefault: SceneJsonValue;
}

export interface StructFieldDescription {
    readonly kind: "struct";
    readonly nullable?: boolean;
    readonly typeName?: string;
    readonly fields: readonly EditorFieldDescription[];
    readonly presentDefault?: SceneJsonValue;
}

export interface CustomFieldDescription {
    readonly kind: "custom";
    readonly typeName: string;
}

export type EditorFieldTypeDescription =
    | NumberFieldDescription
    | PlainFieldDescription
    | StringFieldDescription
    | EntityFieldDescription
    | EnumFieldDescription
    | AssetFieldDescription
    | ListFieldDescription
    | StructFieldDescription
    | CustomFieldDescription;

export type EditorFieldDescription = EditorFieldTypeDescription & {readonly key: string};

export interface EditorComponentDescription {
    readonly typeName: string;
    readonly persistence: ComponentPersistence;
    readonly fields: readonly EditorFieldDescription[];
    readonly inferred: boolean;
    readonly category: string;
}

export interface EditorResourceDescription {
    readonly typeName: string;
    readonly fields: readonly EditorFieldDescription[];
    readonly category?: string;
}

export interface DescribeSchemasResult {
    readonly components: readonly EditorComponentDescription[];
    readonly resources: readonly EditorResourceDescription[];
}

export interface EditorAssetTypeDescription {
    readonly name: string;
    readonly fileSuffixes: readonly string[];
    readonly builtInPaths: readonly string[];
    readonly dataAsset: boolean;
}

export interface DescribeAssetTypesResult {
    readonly assetTypes: readonly EditorAssetTypeDescription[];
}

export interface EditorTickStats {
    readonly ticks: number;
    readonly tickMsTotal: number;
    readonly timeMs: number;
    readonly gameplayTicks: number;
    readonly entityCount: number;
}

export interface EditorEntitySummary {
    readonly entity: Entity;
    readonly recordId: EditorRecordId;
    readonly name: string | null;
    readonly enabled: boolean;
    readonly parent: Entity | null;
    readonly siblingIndex: number;
    readonly prefabSourcePath: string | null;
    readonly componentTypeNames: readonly string[];
    readonly sceneId: number;
}

export interface EditorNextRecordId {
    readonly sceneId: number;
    readonly nextRecordId: number;
}

export interface LoadedScenesState {
    readonly scenes: readonly EditorSceneRef[];
    readonly nextRecordIds: readonly EditorNextRecordId[];
    readonly activeSceneId: number;
    readonly editedSceneIds: readonly number[];
}

export interface ListEntitiesResult extends LoadedScenesState {
    readonly entities: readonly EditorEntitySummary[];
}

export interface EntityListChanges {
    readonly listing: number;
    readonly complete: boolean;
    readonly changed: readonly EditorEntitySummary[];
    readonly removed: readonly Entity[];
}

export type ListEntityChangesResult = LoadedScenesState & EntityListChanges;

export interface InlineSpriteImageSummary {
    readonly inline: {readonly width: number, readonly height: number};
}

export type EditorFieldValue = SceneJsonValue | InlineSpriteImageSummary;

export interface EditorComponentDetails {
    readonly typeName: string;
    readonly inspectable: boolean;
    readonly inferred: boolean;
    readonly fields: {readonly [key: string]: EditorFieldValue};
}

export interface EditorEntityDetails {
    readonly entity: Entity;
    readonly recordId: EditorRecordId;
    readonly name: string | null;
    readonly enabled: boolean;
    readonly parent: Entity | null;
    readonly siblingIndex: number;
    readonly prefabSourcePath: string | null;
    readonly components: readonly EditorComponentDetails[];
}

export interface SetFieldResult {
    readonly value: EditorFieldValue;
}

export interface GetFieldResult {
    readonly value: SceneJsonValue;
}

export interface EditorResourceDetails {
    readonly typeName: string;
    readonly dataAssetPath: string | null;
    readonly fields: {readonly [key: string]: EditorFieldValue};
}

export interface EditorResourceSummary {
    readonly typeName: string;
    readonly dataAssetPath: string | null;
}

export interface ReloadDataAssetResult {
    readonly reloaded: boolean;
}

export interface ReloadPrefabResult {
    readonly reloaded: boolean;
}

export interface DefaultComponentFieldsResult {
    readonly fields: SceneJsonObject;
}

export interface DefaultResourceFieldsResult {
    readonly fields: SceneJsonObject;
}

export interface ListSettingsResult {
    readonly resources: readonly EditorResourceSummary[];
}

export type PaintTilesResult = PaintedTiles;

export type ConnectedTilesResult = ConnectedTiles;

export interface EditorTilePicture {
    readonly width: number;
    readonly height: number;
    readonly rgba: Uint8Array;
}

export interface EditorPaletteTile {
    readonly letter: string;
    readonly name: string;
    readonly picture?: EditorTilePicture;
}

export interface TilePaletteResult {
    readonly tiles: readonly EditorPaletteTile[];
}

export interface SetFieldsResult {
    readonly values: readonly EditorFieldValue[];
}

export interface DestroyEntityResult {
    readonly destroyed: readonly Entity[];
}

export interface SerializeEntitiesResult {
    readonly documentText: string;
    readonly entities: readonly Entity[];
    readonly recordIds: readonly EditorRecordId[];
    readonly report: SceneSaveReport;
}

export interface EditorLinkedComponent {
    readonly entity: Entity;
    readonly typeName: string;
    readonly values: SceneJsonObject;
    readonly linkingKeys: readonly string[];
    readonly lostWithoutLinks: boolean;
}

export interface EditorLinkedResource {
    readonly typeName: string;
    readonly key: string;
    readonly value: SceneJsonValue;
}

export interface EditorEntityLinks {
    readonly components: readonly EditorLinkedComponent[];
    readonly resources: readonly EditorLinkedResource[];
}

export interface EditorCapturedEntities {
    readonly documentText: string;
    readonly entities: readonly Entity[];
    readonly recordIds: readonly EditorRecordId[];
    readonly links: EditorEntityLinks;
}

export interface CaptureEntitiesResult {
    readonly groups: readonly EditorCapturedEntities[];
}

export interface InstantiateEntitiesResult {
    readonly roots: readonly Entity[];
    readonly entities: readonly Entity[];
    readonly recordIds: readonly EditorRecordId[];
    readonly report: SceneLoadReport;
}

export interface EditorPrefabEntity {
    readonly entity: Entity;
    readonly id: number;
}

export interface PrefabOverridesResult {
    readonly sourcePath: string;
    readonly overrides: readonly string[];
    readonly entities: readonly EditorPrefabEntity[];
}

export type EditorComponentAccess = "write" | "read" | "optional" | "required";

export interface EditorSystemComponentAccess {
    readonly typeName: string;
    readonly access: EditorComponentAccess;
}

export interface EditorSystemRunState {
    readonly enabled: boolean;
    readonly running: boolean;
    readonly suspendedWhileEditing: boolean;
}

export interface EditorEntitySystem extends EditorSystemRunState {
    readonly name: string;
    readonly groupPath: readonly string[];
    readonly accessRecorded: boolean;
    readonly components: readonly EditorSystemComponentAccess[];
}

export interface EntitySystemsResult {
    readonly systems: readonly EditorEntitySystem[];
}

export interface EditorSystemNode extends EditorSystemRunState {
    readonly name: string;
    readonly depth: number;
    readonly isGroup: boolean;
    readonly rerunOf?: string;
    readonly averageMs?: number;
    readonly unorderedWith?: readonly string[];
}

export interface EditorSharedComponent {
    readonly typeName: string;
    readonly writes: boolean;
    readonly otherWrites: boolean;
    readonly isResource?: boolean;
}

export interface EditorUnorderedSystem {
    readonly name: string;
    readonly runsFirst: boolean;
    readonly shared: readonly EditorSharedComponent[];
}

export interface SystemTreeResult {
    readonly systems: readonly EditorSystemNode[];
}

export interface EditorSystemStreamAccess {
    readonly read: readonly string[];
    readonly write: readonly string[];
    readonly optional: readonly string[];
}

export interface EditorSystemQuery {
    readonly required: readonly string[];
    readonly excluded: readonly string[];
    readonly streams: readonly EditorSystemStreamAccess[];
}

export interface EditorSystemDetails extends EditorSystemRunState {
    readonly name: string;
    readonly groupPath: readonly string[];
    readonly isGroup: boolean;
    readonly rerunOf?: string;
    readonly updateAfter: readonly string[];
    readonly updateBefore: readonly string[];
    readonly updateLast: boolean;
    readonly averageMs?: number;
    readonly accessRecorded: boolean;
    readonly orderChecked: boolean;
    readonly unordered: readonly EditorUnorderedSystem[];
    readonly queries: readonly EditorSystemQuery[];
}

export interface ApplyPrefabInstanceResult {
    readonly documentText: string;
    readonly entities: readonly EditorPrefabEntity[];
}

export interface CheckPrefabInstancesResult {
    readonly outdated: readonly Entity[];
}

export interface UpdatePrefabInstancesResult {
    readonly updated: readonly Entity[];
}

export interface RenumberSubtreeResult {
    readonly recordIds: readonly EditorRecordId[];
}

export interface PickEntitiesResult {
    readonly entities: readonly Entity[];
}

export interface EditorCameraPose {
    readonly position: EditorVec3;
    readonly rotation: EditorQuaternion;
    readonly fieldOfViewDegrees?: number;
}

export interface EditorEntityBounds {
    readonly entity: Entity;
    readonly min: EditorVec3;
    readonly max: EditorVec3;
    readonly pivot: EditorVec3;
    readonly rotation: EditorQuaternion;
}

export type EditorColliderShape =
    | {readonly kind: "sphere", readonly entity: Entity, readonly trigger: boolean, readonly center: EditorVec3, readonly radius: number}
    | {readonly kind: "box", readonly entity: Entity, readonly trigger: boolean, readonly center: EditorVec3, readonly axes: readonly [EditorVec3, EditorVec3, EditorVec3], readonly halfExtents: EditorVec3}
    | {readonly kind: "capsule", readonly entity: Entity, readonly trigger: boolean, readonly center: EditorVec3, readonly axis: EditorVec3, readonly halfHeight: number, readonly radius: number};

export interface EditorTileMapInfo {
    readonly entity: Entity;
    readonly left: number;
    readonly top: number;
    readonly tileWidth: number;
    readonly tileHeight: number;
    readonly look: number;
}

export interface EditorViewInfo {
    readonly view: EditorView;
    readonly projection: EditorProjection;
    readonly worldToScreen: readonly number[];
    readonly screenWidth: number;
    readonly screenHeight: number;
    readonly camera: EditorCameraPose;
    readonly bounds: readonly EditorEntityBounds[];
    readonly colliders: readonly EditorColliderShape[];
    readonly tileMaps?: readonly EditorTileMapInfo[];
    readonly sceneViews: readonly SceneViewId[];
    readonly presentedFrames?: number;
}

export type EditorUiPlacement = "free" | "flow" | "fixed";

export type EditorUiSizeMode = "fixed" | "fit" | "fill";

export type EditorUiDirection = "row" | "column";

export interface EditorUiBox {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

export interface EditorUiLayout {
    readonly direction: EditorUiDirection;
    readonly paddingLeft: number;
    readonly paddingTop: number;
    readonly paddingRight: number;
    readonly paddingBottom: number;
    readonly gap: number;
}

export interface EditorUiSize {
    readonly widthMode: EditorUiSizeMode;
    readonly width: number;
    readonly heightMode: EditorUiSizeMode;
    readonly height: number;
}

export interface EditorUiOffset {
    readonly x: number;
    readonly y: number;
    readonly anchorX: number;
    readonly anchorY: number;
}

export interface EditorUiNode {
    readonly entity: Entity;
    readonly parent: Entity | null;
    readonly rect: EditorUiBox;
    readonly visible: EditorUiBox;
    readonly rootScale: number;
    readonly placement: EditorUiPlacement;
    readonly layout?: EditorUiLayout;
    readonly size?: EditorUiSize;
    readonly offset?: EditorUiOffset;
}

export interface EditorUiViewInfo {
    readonly view: UiViewId;
    readonly screenWidth: number;
    readonly screenHeight: number;
    readonly nodes: readonly EditorUiNode[];
    readonly presentedFrames?: number;
}

export type EditorFrameInfo = EditorViewInfo | EditorUiViewInfo;

export interface SetSelectionResult {
    readonly entities: readonly Entity[];
}

export interface SaveSceneResult {
    readonly sceneText: string;
    readonly report: SceneSaveReport;
    readonly sceneId: number;
}

export interface ReadSceneResult {
    readonly sceneText: string;
    readonly mode: EditorMode;
    readonly tookMs: number;
}

export interface LoadSceneResult {
    readonly entityCount: number;
    readonly report: SceneLoadReport;
    readonly sceneId: number;
}

export interface UnloadSceneResult {
    readonly activeSceneId: number;
}

export interface SetActiveSceneResult {
    readonly sceneId: number;
}

export interface WorldSnapshot {
    readonly documentText: string;
    readonly mode: EditorMode;
    readonly gameplayTicks: number;
    readonly inCoopSession: boolean;
    readonly entities: readonly Entity[];
    readonly records: readonly (EditorRecordRef | null)[];
    readonly nextRecordIds: readonly EditorNextRecordId[];
    readonly editSnapshotText?: string;
    readonly editSnapshotRecords?: readonly number[];
    readonly editSnapshotRecordIds?: readonly EditorRecordId[];
}

export interface ExportSnapshotResult extends WorldSnapshot {
    readonly tookMs: number;
}

export interface ImportSnapshotResult {
    readonly entities: readonly Entity[];
    readonly records: readonly (EditorRecordRef | null)[];
    readonly report: SceneLoadReport;
}

export interface EditorPlayState {
    readonly mode: EditorMode;
    readonly gameplayTicks: number;
}

export interface EditorServiceState extends EditorPlayState {
    readonly worldStoppedError: string | null;
}

export interface TweenPreviewState {
    readonly previewing: boolean;
}

export interface EmitterPreviewState {
    readonly emitters: number;
    readonly paused: boolean;
}

export interface NetworkServerState {
    readonly listening: boolean;
}

export interface EditorNetworkStats {
    readonly roundTripMs: number;
    readonly bytesSentPerSecond: number;
    readonly bytesReceivedPerSecond: number;
    readonly lastSnapshotBytes: number;
    readonly ghostCount: number;
    readonly deferredGhostCount: number;
    readonly connectionCount: number;
    readonly inputMarginTicks: number;
    readonly lateInputCount: number;
    readonly earlyInputCount: number;
    readonly mispredictionCount: number;
    readonly resimulatedTickCount: number;
    readonly predictedSpawnMissCount: number;
}

export interface NetworkStatsResult {
    readonly stats: EditorNetworkStats | null;
}

export interface BlueprintDebugState {
    readonly graphs: readonly string[];
}

export interface EditorResultByOp {
    readonly describeSchemas: DescribeSchemasResult;
    readonly listEntities: ListEntitiesResult;
    readonly listEntityChanges: ListEntityChangesResult;
    readonly getEntity: EditorEntityDetails;
    readonly getField: GetFieldResult;
    readonly setField: SetFieldResult;
    readonly setFields: SetFieldsResult;
    readonly paintTiles: PaintTilesResult;
    readonly getConnectedTiles: ConnectedTilesResult;
    readonly getTilePalette: TilePaletteResult;
    readonly addComponent: EditorEntityDetails;
    readonly removeComponent: EditorEntityDetails;
    readonly createEntity: EditorEntityDetails;
    readonly destroyEntity: DestroyEntityResult;
    readonly setEnabled: EditorEntityDetails;
    readonly renameEntity: EditorEntityDetails;
    readonly setParent: EditorEntityDetails;
    readonly renumberSubtree: RenumberSubtreeResult;
    readonly serializeEntities: SerializeEntitiesResult;
    readonly captureEntities: CaptureEntitiesResult;
    readonly instantiateEntities: InstantiateEntitiesResult;
    readonly getPrefabOverrides: PrefabOverridesResult;
    readonly getEntitySystems: EntitySystemsResult;
    readonly listSystems: SystemTreeResult;
    readonly getSystem: EditorSystemDetails;
    readonly revertPrefabInstance: PrefabOverridesResult;
    readonly applyPrefabInstance: ApplyPrefabInstanceResult;
    readonly checkPrefabInstances: CheckPrefabInstancesResult;
    readonly updatePrefabInstances: UpdatePrefabInstancesResult;
    readonly pickEntities: PickEntitiesResult;
    readonly setEditorCamera: EditorViewInfo;
    readonly getViewInfo: EditorViewInfo;
    readonly pickUiNodes: PickEntitiesResult;
    readonly getUiViewInfo: EditorUiViewInfo;
    readonly setSelection: SetSelectionResult;
    readonly setOthersSelection: SetSelectionResult;
    readonly saveScene: SaveSceneResult;
    readonly readScene: ReadSceneResult;
    readonly loadScene: LoadSceneResult;
    readonly unloadScene: UnloadSceneResult;
    readonly setActiveScene: SetActiveSceneResult;
    readonly exportSnapshot: ExportSnapshotResult;
    readonly importSnapshot: ImportSnapshotResult;
    readonly setMode: EditorServiceState;
    readonly step: EditorServiceState;
    readonly describeAssetTypes: DescribeAssetTypesResult;
    readonly getTickStats: EditorTickStats;
    readonly getResource: EditorResourceDetails;
    readonly setResourceField: SetFieldResult;
    readonly addResource: EditorResourceDetails;
    readonly removeResource: EditorResourceDetails;
    readonly listSettings: ListSettingsResult;
    readonly reloadDataAsset: ReloadDataAssetResult;
    readonly reloadPrefab: ReloadPrefabResult;
    readonly defaultComponentFields: DefaultComponentFieldsResult;
    readonly defaultResourceFields: DefaultResourceFieldsResult;
    readonly startTweenPreview: TweenPreviewState;
    readonly stopTweenPreview: TweenPreviewState;
    readonly controlEmitterPreview: EmitterPreviewState;
    readonly startNetworkServer: NetworkServerState;
    readonly getNetworkStats: NetworkStatsResult;
    readonly setBlueprintDebug: BlueprintDebugState;
    readonly clearBlueprintDebug: BlueprintDebugState;
}

export type EditorResultOf<R extends EditorRequest> = EditorResultByOp[R["op"]];

export type EditorResult = EditorResultByOp[EditorOp];

export interface EditorBlueprintSource {
    readonly graph: string;
    readonly path: string;
    readonly nodeId: string | null;
}

export interface EditorConsoleEvent {
    readonly kind: "console";
    readonly level: EditorConsoleLevel;
    readonly text: string;
    readonly timeMs: number;
    readonly stack?: string;
    readonly blueprint?: EditorBlueprintSource;
}

export interface EditorWorldStoppedEvent {
    readonly kind: "worldStopped";
    readonly error: string;
    readonly stack?: string;
}

export interface EditorModeChangedEvent {
    readonly kind: "modeChanged";
    readonly mode: EditorMode;
    readonly gameplayTicks: number;
}

export interface EditorGameCameraChangedEvent {
    readonly kind: "gameCameraChanged";
    readonly present: boolean;
}

export interface EditorTweenPreviewChangedEvent extends TweenPreviewState {
    readonly kind: "tweenPreviewChanged";
}

export interface EditorEmitterPreviewChangedEvent extends EmitterPreviewState {
    readonly kind: "emitterPreviewChanged";
}

export type EditorBlueprintTraceValue = number | boolean | string | null | readonly number[];

export interface EditorBlueprintNodeTrace {
    readonly id: string;
    readonly runs: number;
    readonly values: {readonly [pin: string]: EditorBlueprintTraceValue};
}

export interface EditorBlueprintTraceEvent {
    readonly kind: "blueprintTrace";
    readonly graph: string;
    readonly tick: number;
    readonly entity: Entity | null;
    readonly nodes: readonly EditorBlueprintNodeTrace[];
    readonly hitBreakpoint?: string;
}

export interface EditorNoticeEvent {
    readonly kind: "notice";
    readonly level: "info" | "warn";
    readonly text: string;
}

export interface EditorPrefabsOutdatedEvent {
    readonly kind: "prefabsOutdated";
    readonly sourcePaths: readonly string[];
}

export type EditorEvent =
    | EditorConsoleEvent
    | EditorNoticeEvent
    | EditorPrefabsOutdatedEvent
    | EditorWorldStoppedEvent
    | EditorModeChangedEvent
    | EditorGameCameraChangedEvent
    | EditorTweenPreviewChangedEvent
    | EditorEmitterPreviewChangedEvent
    | EditorBlueprintTraceEvent;

export interface EditorRequestMessage {
    readonly type: typeof EDITOR_MESSAGE_TYPE;
    readonly requestId: number;
    readonly request: EditorRequest;
}

export interface EditorSuccessMessage {
    readonly type: typeof EDITOR_MESSAGE_TYPE;
    readonly requestId: number;
    readonly ok: true;
    readonly result: EditorResult;
}

export interface EditorFailureMessage {
    readonly type: typeof EDITOR_MESSAGE_TYPE;
    readonly requestId: number;
    readonly ok: false;
    readonly error: string;
    readonly stack?: string;
}

export type EditorResponseMessage = EditorSuccessMessage | EditorFailureMessage;

export interface EditorEventMessage {
    readonly type: typeof EDITOR_MESSAGE_TYPE;
    readonly event: EditorEvent;
}

export type EditorWorldMessage = EditorResponseMessage | EditorEventMessage;
