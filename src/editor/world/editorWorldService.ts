import {DebugWorld, EntityCommandBufferSystem, PlaySessions} from "../../engine/core";
import type {ResourceCtor} from "../../engine/core/resource";
import {FrameRunner} from "../../engine/core/frameRunner";
import {recreateSystems} from "../../engine/core/recreateSystems";
import {removeEveryTask} from "../../engine/tasks";
import type {SystemErrorHandler} from "../../engine/core/debugWorld";
import type {Entity, RequestedQuitHandling, Resource, System, SystemCtor, World, WorldStoppedEvent} from "../../engine/core";
import {timerFrameScheduler} from "../../engine/platform";
import type {FrameCallback, FrameScheduler} from "../../engine/platform";
import {adoptStackFrames, errorFramesOf} from "../../engine/debugging/errorStack";
import {
    applySceneInPlace,
    DataAssets,
    describeSchemaChange,
    deserializeInto,
    encodeDataAssetFields,
    NO_SCENE_ID,
    parseSceneDocument,
    PREFAB_ASSET_TYPE_NAME,
    PrefabAsset,
    PrefabSpawner,
    sceneAssetPaths,
    SceneManager,
    sceneDocumentText,
    sceneEntitiesInCreationOrder,
    serializeEntities,
    serializeEntityGroups,
    serializeWorld,
    instantiateDocument,
    withoutSceneMembership,
} from "../../engine/scene";
import type {
    ComponentSchemaRegistry,
    DataAssetSchemaChanges,
    SceneAssetLoader,
    SceneAssetReference,
    SceneDocument,
    SceneJsonObject,
    SceneLoadResult,
    ScenePreload,
} from "../../engine/scene";
import {EDITOR_MESSAGE_TYPE} from "../editorProtocol";
import {isEditorRequestMessage, requestIdOfMalformedEditorRequest} from "../editorProtocolGuards";
import type {
    AddResourceRequest,
    EditorComponentValues,
    EditorEntityDetails,
    EditorEntitySummary,
    EditorEvent,
    EditorMode,
    EditorOp,
    EditorRequest,
    EditorRequestMessage,
    EditorFailureMessage,
    EditorResourceDetails,
    EditorResponseMessage,
    EditorResult,
    EditorSceneRef,
    EditorFrameInfo,
    EditorServiceState,
    EditorUiViewInfo,
    EditorViewInfo,
    EditorWorldMessage,
    ExportSnapshotResult,
    ImportSnapshotRequest,
    ImportSnapshotResult,
    InstantiateEntitiesRequest,
    NetworkServerState,
    InstantiateEntitiesResult,
    ListEntitiesResult,
    ListEntityChangesResult,
    LoadedScenesState,
    LoadSceneRequest,
    LoadSceneResult,
    ReloadDataAssetResult,
    ReloadPrefabResult,
    RenumberSubtreeResult,
    ReadSceneResult,
    SaveSceneResult,
    SetActiveSceneResult,
    SetFieldResult,
    SetResourceFieldRequest,
    TweenPreviewState,
    UnloadSceneResult,
    UnlistedResources,
    UpdatePrefabInstancesRequest,
    UpdatePrefabInstancesResult,
} from "../editorProtocol";
import {editorNetworkStatsOf} from "./editorNetworkServer";
import type {EditorNetworkServerHost} from "./editorNetworkServer";
import {GameplaySystemGate, GameplayTickCounterSystem} from "./gameplaySystemGate";
import {applyPresentationDerivations} from "./presentationDerivations";
import {entitySystems} from "./entitySystems";
import {SystemOrderCheck} from "./systemOrderCheck";
import {systemDetails, systemTree} from "./systemTree";
import {QueryAccessRecorder} from "../../engine/core/systemIntrospection";
import {EntityListing} from "./entityListing";
import {entityDetails, entitySummaries, parentOf, requireSceneEntity, sceneEntityCount, sceneRoots} from "./entityInspection";
import {endReloadedCoopSession} from "./reloadedCoopSession";
import {describeSchemas} from "./schemaDescription";
import {SceneMembership} from "./sceneMembership";
import {SceneRecordIds} from "./sceneRecordIds";
import {serializeSceneRoots} from "./sceneRootSerialization";
import {
    addComponentTo,
    defaultComponentFields,
    createEditorEntity,
    destroyAllEntities,
    destroyWithDescendants,
    removeComponentFrom,
    renameEntity,
    setEntityEnabled,
} from "./entityEditing";
import {linksAcrossGroups} from "./entityLinks";
import {assetReferencesOf, assetReferencesOfEdits, assignField, assignFields, fullFieldValueOf} from "./fieldEditing";
import {setParent} from "./hierarchyEditing";
import {PlayEndListeners} from "./playEndListeners";
import {EditorViews} from "./editorViews";
import type {SceneViewPresenter} from "./editorViews";
import {isUiViewId} from "../project/dockPanelIds";
import type {FramedViewId, SceneViewId} from "../project/dockPanelIds";
import {withScriptNames} from "../project/namedScripts";
import {PrefabLibrary} from "./prefabEditing";
import type {UpdatedPrefabInstance} from "./prefabEditing";
import {prefabPathsIn} from "./prefabMatching";
import {missingPrefabIdsNotice, syncNotices} from "./prefabNotices";
import {BlueprintDebugging} from "./blueprintDebugging";
import {BlueprintFailures} from "./blueprintFailures";
import {ConsoleForwarder} from "./consoleForwarding";
import {EditorErrorReporter} from "./editorErrorReporter";
import {editorWorldSnapshot, exportWorldSnapshot, importedEditSnapshot, requireOneRecordIdPerRecord, snapInterpolatedTransforms} from "./editorSnapshots";
import type {EditorWorldSnapshot} from "./editorSnapshots";
import {connectedTilesIn, paintTileMap, tilePaletteOf} from "./editorTileMaps";
import {EmitterPreview} from "./emitterPreview";
import {TweenPreview} from "./tweenPreview";
import {EDIT_DURING_TWEEN_PREVIEW_TEXT, TWEEN_PREVIEW_EFFECTS} from "./tweenPreviewEffects";
import {isTweenSystem, tweenSystemsOf} from "./tweenPreviewSystems";
import {
    addResource,
    assignResourceField,
    dataAssetPathOfResource,
    defaultResourceFields,
    describeAssetTypes,
    listSettings,
    removeResource,
    editedResourceAssetReferences,
    resourceAssetReferences,
    resourceDetails,
    withoutDataAssetResources,
} from "./settingsInspection";
import {EditorSceneResources} from "./editorSceneResources";
import {errorText} from "../../engine/debugging/errorText";

export interface EditorServiceScope {
    postMessage(message: EditorWorldMessage): void;
    addEventListener(type: "message", listener: (event: {readonly data: unknown}) => void): void;
}

export interface EditorWorldServiceOptions {
    readonly preloadAssets?: ScenePreload;
    readonly gameplaySystems?: readonly SystemCtor<System>[];
    readonly systemsRecreatedOnStop?: readonly SystemCtor<System>[];
    readonly scenes?: SceneManager;
    readonly refetchFiles?: (paths: readonly string[]) => Promise<void>;
    readonly onFirstFrame?: () => void;
    readonly networkServer?: EditorNetworkServerHost;
}

interface ReadPrefab {
    readonly path: string;
    readonly document: SceneDocument;
}

type SessionMode = Exclude<EditorMode, "edit">;

const UNSAVED_SCENE_NAME = "this scene";
const NO_VALUES: SceneJsonObject = {};
const NO_ENTITIES: readonly Entity[] = [];
const NO_COMPONENT_VALUES: EditorComponentValues = {};
const PLAIN_STOP_TEXT = "The world was stopped";
const EDIT_AFTER_QUIT_TEXT = "The game quit and play stopped while this edit loaded its assets, so the edit was not applied";
const SKIPPED_UNKNOWN_TYPES = "skip";
const REPORTED_SCHEMA_CHANGES = "report";
const OPENED_SCENE_MODE = "single";
const ADDED_SCENE_MODE = "additive";
const OPENED_SCENE_PERSISTENT_ENTITIES = "destroy";
const NO_GAMEPLAY_SYSTEMS: readonly SystemCtor<System>[] = [];
const NO_RECREATED_SYSTEMS: readonly SystemCtor<System>[] = [];
const QUIT_HANDLED_BY_EDITOR: RequestedQuitHandling = "handled";
const QUIT_LEFT_TO_APP: RequestedQuitHandling = "proceed";
const GAME_CAMERA_ASSUMED_PRESENT = true;
const WORLD_STOPS_ON_SYSTEM_ERRORS: SystemErrorHandler | undefined = undefined;
const PREVIEWING: TweenPreviewState = {previewing: true};
const NOT_PREVIEWING: TweenPreviewState = {previewing: false};
const NOT_LISTENING = false;
const HOST_WHILE_EDITING_TEXT = "Cannot host a network session while editing; it runs during play";
const RESET_UNLISTED_RESOURCES: UnlistedResources = "reset";
const UNNUMBERED_RANK = 0;
const ONE_STEP = 1;
const NEXT_TICK = 1;

function adoptedCount(entities: readonly Entity[], recordIds: readonly number[]): number {
    return Math.min(entities.length, recordIds.length);
}

export function editorSceneManager(world: World, registry: ComponentSchemaRegistry, preload?: ScenePreload): SceneManager {
    return new SceneManager(world, registry, {preload, unknownComponentTypes: SKIPPED_UNKNOWN_TYPES, schemaChanges: REPORTED_SCHEMA_CHANGES});
}

function warnDataAssetSchemaChanges(report: DataAssetSchemaChanges): void {
    for (const change of report.changes) console.warn(`Data asset ${report.path}: ${describeSchemaChange(change)}`);
}

function namedFramesOf(error: unknown): string | undefined {
    const frames = errorFramesOf(error);
    return frames === undefined ? undefined : withScriptNames(frames);
}

function failureMessage(requestId: number, text: string, cause: unknown): EditorFailureMessage {
    const stack = namedFramesOf(cause);
    const failure: EditorFailureMessage = {type: EDITOR_MESSAGE_TYPE, requestId, ok: false, error: text};
    return stack === undefined ? failure : {...failure, stack};
}

function liveOnly(world: World, entities: readonly (Entity | undefined)[]): Entity[] {
    return entities.filter((entity): entity is Entity => entity !== undefined && world.entityManager.exists(entity));
}

export class EditorWorldService {
    private _mode: EditorMode = "edit";
    private snapshot: EditorWorldSnapshot | undefined;
    private frames: FrameRunner | undefined;
    private tickCount = 0;
    private tickMsTotal = 0;
    private pendingRequests: Promise<void> = Promise.resolve();
    private attached = true;
    private stepping = false;
    private quitStops = 0;
    private stoppedError: string | undefined;
    private firstFrameListener: (() => void) | undefined;
    private reportedGameCamera = GAME_CAMERA_ASSUMED_PRESENT;
    private tweenPreview: TweenPreview | undefined;
    private readonly emitters: EmitterPreview;
    private readonly gate: GameplaySystemGate;
    private readonly tickCounter: GameplayTickCounterSystem;
    private readonly scenes: SceneManager;
    private readonly membership: SceneMembership;
    private readonly recordIds: SceneRecordIds;
    private readonly listing: EntityListing;
    private readonly sceneResources: EditorSceneResources;
    private readonly editedScenes = new Set<number>();
    private readonly assets: SceneAssetLoader;
    private readonly views: EditorViews;
    private readonly prefabs: PrefabLibrary;
    private readonly consoleForwarder: ConsoleForwarder;
    private readonly errorReporter: EditorErrorReporter;
    private readonly blueprints: BlueprintDebugging;
    private readonly queryAccess: QueryAccessRecorder;
    private readonly orderCheck: SystemOrderCheck;
    private readonly onWorldStopped = (event: WorldStoppedEvent) => this.worldStopped(event.error);
    private readonly onDataAssetSchemaChanged = (report: DataAssetSchemaChanges) => warnDataAssetSchemaChanges(report);

    public constructor(
        private readonly scope: EditorServiceScope,
        private readonly world: World,
        private readonly registry: ComponentSchemaRegistry,
        private readonly options: EditorWorldServiceOptions,
    ) {
        this.gate = new GameplaySystemGate(world, options.gameplaySystems ?? NO_GAMEPLAY_SYSTEMS);
        this.tickCounter = world.getOrCreateSystem(GameplayTickCounterSystem);
        this.scenes = options.scenes ?? editorSceneManager(world, registry, options.preloadAssets);
        this.membership = new SceneMembership(world, this.scenes);
        this.recordIds = new SceneRecordIds(world, this.membership);
        this.listing = new EntityListing(world, {
            summaries: () => this.listedSummaries(),
            activeSceneId: () => this.membership.activeSceneId(),
            recordIdsVersion: () => this.recordIds.version,
        });
        this.sceneResources = new EditorSceneResources(world, registry);
        this.assets = this.scenes.assets;
        this.views = new EditorViews(world);
        this.emitters = new EmitterPreview(world, state => this.postEvent({kind: "emitterPreviewChanged", ...state}));
        this.prefabs = new PrefabLibrary(world, registry, this.assets);
        this.blueprints = new BlueprintDebugging(world, event => this.postEvent(event));
        const blueprintFailures = new BlueprintFailures(system => this.blueprints.takeFailureSource(system));
        this.errorReporter = new EditorErrorReporter(blueprintFailures);
        this.consoleForwarder = new ConsoleForwarder(event => this.postEvent(event), blueprintFailures);
        this.firstFrameListener = options.onFirstFrame;
        this.queryAccess = new QueryAccessRecorder(world);
        this.orderCheck = new SystemOrderCheck(world, this.queryAccess);
    }

    public get mode(): EditorMode {
        return this._mode;
    }

    public get gameplayTicks(): number {
        return this.tickCounter.ticks;
    }

    public showSceneView(view: SceneViewId, presenter: SceneViewPresenter): void {
        if (this.attached) this.views.showScene(view, presenter);
    }

    public closeSceneView(view: SceneViewId): void {
        if (this.attached) this.views.closeScene(view);
    }

    public showFramedView(view: FramedViewId, presenter: SceneViewPresenter): void {
        if (isUiViewId(view)) this.showUiView(presenter);
        else this.showSceneView(view, presenter);
    }

    public closeFramedView(view: FramedViewId): void {
        if (isUiViewId(view)) this.closeUiView();
        else this.closeSceneView(view);
    }

    public framedViewInfo(view: FramedViewId): EditorFrameInfo | undefined {
        return isUiViewId(view) ? this.uiFrameInfo() : this.sceneFrameInfo(view);
    }

    public showUiView(presenter: SceneViewPresenter): void {
        if (this.attached) this.views.showUi(presenter);
    }

    public closeUiView(): void {
        if (this.attached) this.views.closeUi();
    }

    public uiFrameInfo(): EditorUiViewInfo | undefined {
        return this.attached ? this.views.uiFrameInfo() : undefined;
    }

    public get uiViewCamera(): Entity | undefined {
        return this.views.uiCamera;
    }

    public sceneCameraOf(view: SceneViewId): Entity | undefined {
        return this.views.editorCameraOf(view);
    }

    public sceneFrameInfo(view: SceneViewId): EditorViewInfo | undefined {
        return this.attached ? this.views.frameInfo(view) : undefined;
    }

    public get sceneCamera(): Entity | undefined {
        return this.views.editorCamera;
    }

    public get worldStoppedError(): string | undefined {
        return this.stoppedError;
    }

    public attach(): void {
        this.world.pause();
        this.gate.suspend();
        this.queryAccess.attach();
        this.world.onStopped.add(this.onWorldStopped);
        this.world.keepsEntitiesWhenStopped = true;
        this.setSystemErrorHandler(this.errorReporter);
        this.consoleForwarder.attach();
        this.blueprints.attach();
        this.reportDataAssetSchemaChanges();
        this.views.apply();
        this.startLoop();
        this.scope.addEventListener("message", event => this.receive(event.data));
    }

    public detach(): void {
        this.attached = false;
        this.endTweenPreview();
        this.emitters.end();
        this.stopLoop();
        this.world.onStopped.remove(this.onWorldStopped);
        this.world.keepsEntitiesWhenStopped = false;
        this.setSystemErrorHandler(WORLD_STOPS_ON_SYSTEM_ERRORS);
        this.world.resources.tryGet(DataAssets)?.onSchemaChanged.remove(this.onDataAssetSchemaChanged);
        this.consoleForwarder.detach();
        this.blueprints.detach();
        this.queryAccess.detach();
        this.views.dispose();
        this.world.pause();
        this.gate.resume();
    }

    private setSystemErrorHandler(handlerOrUndefined: SystemErrorHandler | undefined): void {
        if (this.world instanceof DebugWorld) this.world.systemErrorHandler = handlerOrUndefined;
    }

    public handleRequestedQuit(): RequestedQuitHandling {
        if (!this.attached) return QUIT_LEFT_TO_APP;
        if (this.stoppedError === undefined) this.stopGameplayThatQuit();
        return QUIT_HANDLED_BY_EDITOR;
    }

    private receive(data: unknown): void {
        if (!this.attached) return;
        if (isEditorRequestMessage(data)) {
            this.pendingRequests = this.pendingRequests.then(() => this.answer(data)).catch(error => {
                console.error(`Editor: could not answer request ${data.requestId}: ${errorText(error)}`);
            });
            return;
        }
        const requestId = requestIdOfMalformedEditorRequest(data);
        if (requestId !== undefined) this.post({type: EDITOR_MESSAGE_TYPE, requestId, ok: false, error: "Malformed editor request"});
    }

    private async answer(message: EditorRequestMessage): Promise<void> {
        const requestId = message.requestId;
        let response: EditorResponseMessage;
        try {
            response = {type: EDITOR_MESSAGE_TYPE, requestId, ok: true, result: await this.performApplyingViews(message.request)};
        } catch (error) {
            response = failureMessage(requestId, errorText(error), error);
        }
        try {
            this.post(response);
        } catch (error) {
            this.post(failureMessage(requestId, `The result could not be sent: ${errorText(error)}`, error));
        }
    }

    private async performApplyingViews(request: EditorRequest): Promise<EditorResult> {
        try {
            return await this.perform(request);
        } finally {
            if (this.attached) this.views.apply();
        }
    }

    private post(message: EditorWorldMessage): void {
        if (this.attached) this.scope.postMessage(message);
    }

    private postEvent(event: EditorEvent): void {
        this.post({type: EDITOR_MESSAGE_TYPE, event});
    }

    private edit<T>(touched: readonly (Entity | undefined)[], action: () => T, touchedAfter: (result: T) => readonly (Entity | undefined)[] = () => NO_ENTITIES): T {
        const scenesBefore = this.scenesOf(touched);
        const result = action();
        const after = liveOnly(this.world, [...touched, ...touchedAfter(result)]);
        this.prefabs.refreshAround(after);
        this.markScenesEdited([...scenesBefore, ...this.scenesOf(after)]);
        return result;
    }

    private recordsSceneEdits(): boolean {
        return this._mode === "edit";
    }

    private scenesOf(entities: readonly (Entity | undefined)[]): number[] {
        if (!this.recordsSceneEdits()) return [];
        return liveOnly(this.world, entities).map(entity => this.membership.sceneIdOf(entity));
    }

    private markScenesEdited(sceneIds: readonly number[]): void {
        if (!this.recordsSceneEdits()) return;
        for (const sceneId of sceneIds) this.editedScenes.add(sceneId);
    }

    private requireEditing(action: string): void {
        if (this._mode !== "edit") throw new Error(`Cannot ${action} while the game runs; stop it first`);
    }

    private async preload(references: readonly SceneAssetReference[]): Promise<void> {
        if (references.length > 0) await this.scenes.preloadAssets(references);
    }

    private async preloadDocument(document: SceneDocument): Promise<void> {
        await this.preload(sceneAssetPaths(document, this.registry));
    }

    private async preloadForEdit(references: readonly SceneAssetReference[]): Promise<void> {
        const quitStopsBefore = this.quitStops;
        await this.preload(references);
        if (this.quitStops !== quitStopsBefore) throw new Error(EDIT_AFTER_QUIT_TEXT);
    }

    private async perform(request: EditorRequest): Promise<EditorResult> {
        const {world, registry} = this;
        this.settleTweenPreviewFor(request.op);
        switch (request.op) {
            case "describeSchemas":
                return describeSchemas(world, registry);
            case "listEntities":
                return this.listEntities();
            case "listEntityChanges":
                return this.listEntityChanges(request.since);
            case "getEntity":
                return this.details(request.entity);
            case "getField":
                return {value: fullFieldValueOf(world, registry, request.entity, request.typeName, request.key)};
            case "setField":
                await this.preloadForEdit(assetReferencesOfEdits(registry, [request]));
                return this.edit([request.entity], () => ({value: assignField(world, registry, this.assets, request)}));
            case "setFields":
                await this.preloadForEdit(assetReferencesOfEdits(registry, request.edits));
                return this.edit(request.edits.map(edit => edit.entity), () => ({values: assignFields(world, registry, this.assets, request.edits)}));
            case "paintTiles":
                return this.edit([request.entity], () => paintTileMap(world, request));
            case "getConnectedTiles":
                return connectedTilesIn(world, request);
            case "getTilePalette":
                return tilePaletteOf(world, request.entity);
            case "addComponent": {
                const values = request.values ?? NO_VALUES;
                await this.preloadForEdit(assetReferencesOf(registry, request.typeName, values));
                return this.edit([request.entity], () => {
                    addComponentTo(world, registry, this.assets, request.entity, request.typeName, values);
                    return this.details(request.entity);
                });
            }
            case "removeComponent":
                return this.edit([request.entity], () => {
                    removeComponentFrom(world, registry, request.entity, request.typeName);
                    return this.details(request.entity);
                });
            case "createEntity": {
                const components = request.components ?? NO_COMPONENT_VALUES;
                await this.preloadForEdit(Object.entries(components).flatMap(([typeName, values]) => assetReferencesOf(registry, typeName, values)));
                return this.edit([request.parent], () => {
                    const created = createEditorEntity(world, registry, this.assets, request.name, request.parent, components);
                    if (request.parent === undefined && request.scene !== undefined) this.membership.placeRoot(created, request.scene);
                    if (request.recordId !== undefined) this.recordIds.adopt([created], [request.recordId]);
                    return this.details(created);
                }, created => [created.entity]);
            }
            case "destroyEntity": {
                const parent = parentOf(world, requireSceneEntity(world, request.entity));
                const scenes = this.scenesOf([request.entity]);
                const destroyed = this.edit([parent], () => ({destroyed: destroyWithDescendants(world, request.entity)}));
                this.markScenesEdited(scenes);
                return destroyed;
            }
            case "setEnabled":
                return this.edit([request.entity], () => {
                    setEntityEnabled(world, request.entity, request.enabled);
                    return this.details(request.entity);
                });
            case "renameEntity":
                return this.edit([request.entity], () => {
                    renameEntity(world, request.entity, request.name);
                    return this.details(request.entity);
                });
            case "setParent": {
                const previous = parentOf(world, requireSceneEntity(world, request.entity));
                const sceneBefore = this.membership.rootSceneOf(request.entity);
                return this.edit([previous, request.parent ?? undefined, request.entity], () => {
                    setParent(world, request.entity, request.parent, request.siblingIndex);
                    if (request.parent === null) this.membership.placeRoot(request.entity, request.scene ?? sceneBefore);
                    return this.details(request.entity);
                });
            }
            case "renumberSubtree":
                return this.renumberSubtree(request.entity, request.recordIds);
            case "serializeEntities": {
                applyPresentationDerivations(world);
                const saved = serializeEntities(world, registry, request.entities.map(entity => requireSceneEntity(world, entity)));
                this.assignMissingRecordIds();
                return {documentText: sceneDocumentText(saved.document), entities: saved.entities, recordIds: this.recordIds.recordIdsOf(saved.entities), report: saved.report};
            }
            case "captureEntities": {
                const groups = request.groups.map(entities => entities.map(entity => requireSceneEntity(world, entity)));
                applyPresentationDerivations(world);
                const saved = serializeEntityGroups(world, registry, groups);
                this.assignMissingRecordIds();
                const links = linksAcrossGroups(world, registry, groups);
                return {
                    groups: saved.map(({document, entities}, index) => ({
                        documentText: sceneDocumentText(document),
                        entities,
                        recordIds: this.recordIds.recordIdsOf(entities),
                        links: links[index],
                    })),
                };
            }
            case "instantiateEntities":
                return this.instantiateEntities(request);
            case "getPrefabOverrides":
                return this.prefabs.overridesOf(request.entity);
            case "getEntitySystems":
                return entitySystems(world, registry, this.queryAccess, this.gate, request.entity);
            case "listSystems":
                return systemTree(world, this.queryAccess, this.gate, this.orderCheck);
            case "getSystem":
                return systemDetails(world, registry, this.queryAccess, this.gate, this.orderCheck, request.name);
            case "revertPrefabInstance": {
                const scenes = this.scenesOf([request.entity]);
                if (request.documentText !== undefined) await this.rememberPrefabOf(request.entity, request.documentText);
                const {created} = this.prefabs.revert(request.entity, request.paths);
                if (request.recordIds !== undefined) this.adoptCreated(created, request.recordIds);
                this.markScenesEdited(scenes);
                return this.prefabs.overridesOf(request.entity);
            }
            case "applyPrefabInstance": {
                const {document, entities} = this.prefabs.apply(request.entity);
                return {documentText: sceneDocumentText(document), entities};
            }
            case "checkPrefabInstances":
                return {outdated: this.prefabs.rememberUnlessOutdated(request.sourcePath, parseSceneDocument(request.documentText))};
            case "updatePrefabInstances":
                return await this.updatePrefabInstances(request);
            case "pickEntities":
                return {entities: this.views.pick(request.x, request.y, request.view)};
            case "setEditorCamera":
                this.views.setEditorCamera(request.view, request.position, request.rotation, request.fieldOfViewDegrees);
                return this.views.viewInfo(request.view, NO_ENTITIES);
            case "getViewInfo":
                return this.views.viewInfo(request.view, request.entities ?? NO_ENTITIES);
            case "pickUiNodes":
                return {entities: this.views.pickUi(request.x, request.y)};
            case "getUiViewInfo":
                return this.views.uiViewInfo(request.entities ?? NO_ENTITIES);
            case "setSelection":
                return {entities: this.views.setSelection(request.entities)};
            case "setOthersSelection":
                return {entities: this.views.setOthersSelection(request.entities)};
            case "saveScene":
                return this.saveScene(request.scene);
            case "readScene":
                return this.readScene(request.scene);
            case "loadScene":
                return await this.loadScene(request);
            case "unloadScene":
                return this.unloadScene(request.sceneId);
            case "setActiveScene":
                return this.setActiveScene(request.scene);
            case "exportSnapshot":
                return this.exportSnapshot();
            case "importSnapshot":
                return await this.importSnapshot(request);
            case "setMode":
                return this.changeMode(() => this.setMode(request.mode));
            case "step":
                return this.changeMode(() => this.step(request.count ?? ONE_STEP));
            case "describeAssetTypes":
                return describeAssetTypes(registry);
            case "getTickStats":
                return {ticks: this.tickCount, tickMsTotal: this.tickMsTotal, timeMs: performance.now(), gameplayTicks: this.gameplayTicks, entityCount: sceneEntityCount(world)};
            case "listSettings":
                return listSettings(world, registry);
            case "getResource":
                return resourceDetails(world, registry, request.typeName);
            case "setResourceField":
                return this.setResourceField(request);
            case "addResource":
                return this.addResource(request);
            case "removeResource":
                return this.removeResource(request.typeName);
            case "reloadDataAsset":
                return this.reloadDataAsset(request.path);
            case "reloadPrefab":
                return this.reloadPrefab(request.path);
            case "defaultComponentFields":
                await this.preloadForEdit(assetReferencesOf(registry, request.typeName, NO_VALUES));
                return {fields: defaultComponentFields(world, registry, this.assets, request.typeName)};
            case "defaultResourceFields":
                return {fields: defaultResourceFields(registry, request.typeName)};
            case "startTweenPreview":
                return this.startTweenPreview(request.entities);
            case "stopTweenPreview":
                return NOT_PREVIEWING;
            case "controlEmitterPreview":
                return this.emitters.control(request.action);
            case "startNetworkServer":
                return this.startNetworkServer();
            case "getNetworkStats":
                return {stats: editorNetworkStatsOf(world)};
            case "setBlueprintDebug":
                return this.blueprints.watch(request);
            case "clearBlueprintDebug":
                return this.blueprints.unwatch(request.graph);
        }
    }

    private startNetworkServer(): NetworkServerState {
        if (this._mode === "edit") throw new Error(HOST_WHILE_EDITING_TEXT);
        this.requireRunningWorld("host a network session");
        return {listening: this.options.networkServer?.listen() ?? NOT_LISTENING};
    }

    private settleTweenPreviewFor(op: EditorOp): void {
        if (this.tweenPreview === undefined) return;
        switch (TWEEN_PREVIEW_EFFECTS[op]) {
            case "keeps":
                return;
            case "ends":
                this.endTweenPreview();
                return;
            case "rejects":
                throw new Error(EDIT_DURING_TWEEN_PREVIEW_TEXT);
        }
    }

    private startTweenPreview(entities: readonly Entity[]): TweenPreviewState {
        this.requireEditing("preview tweens");
        this.requireRunningWorld("preview tweens");
        this.assignMissingRecordIds();
        const preview = TweenPreview.start(this.world, this.registry, entities, this.recordIds);
        for (const tweenType of preview.tweenTypes) this.ensureGatedSystems(tweenSystemsOf(tweenType));
        this.tweenPreview = preview;
        this.postEvent({kind: "tweenPreviewChanged", ...PREVIEWING});
        return PREVIEWING;
    }

    private ensureGatedSystems(systems: readonly SystemCtor<System>[]): void {
        for (const system of systems) this.world.getOrCreateSystem(system);
        this.gate.addGameplaySystems(systems);
    }

    private endTweenPreview(): void {
        const preview = this.tweenPreview;
        if (preview === undefined) return;
        this.tweenPreview = undefined;
        this.gate.suspend();
        this.discardPendingCommands();
        this.restoreInPlace(preview.snapshot);
        snapInterpolatedTransforms(this.world);
        this.postEvent({kind: "tweenPreviewChanged", ...NOT_PREVIEWING});
    }

    private endFinishedTweenPreview(): void {
        if (this.tweenPreview?.hasFinished(this.world) === true) this.endTweenPreview();
    }

    private restoreInPlace(snapshot: EditorWorldSnapshot): void {
        const restored = applySceneInPlace(this.world, this.registry, snapshot, {assets: this.assets, schemaChanges: REPORTED_SCHEMA_CHANGES});
        this.recordIds.adopt(restored.entities, snapshot.recordIds);
    }

    private assignMissingRecordIds(): void {
        if (this.recordsSceneEdits()) this.recordIds.assignMissing();
    }

    private details(entity: Entity): EditorEntityDetails {
        this.assignMissingRecordIds();
        return entityDetails(this.world, this.registry, entity, recorded => this.recordIds.recordIdOf(recorded));
    }

    private reportDataAssetSchemaChanges(): void {
        const dataAssets = this.world.resources.tryGet(DataAssets);
        if (dataAssets === undefined) return;
        for (const report of dataAssets.schemaChangeReports()) warnDataAssetSchemaChanges(report);
        dataAssets.onSchemaChanged.add(this.onDataAssetSchemaChanged);
    }

    private async reloadDataAsset(path: string): Promise<ReloadDataAssetResult> {
        const dataAssets = this.world.resources.tryGet(DataAssets);
        if (dataAssets === undefined || !dataAssets.isLoaded(path)) return {reloaded: false};
        await this.options.refetchFiles?.([path]);
        const asset = dataAssets.reload(path);
        if (asset === undefined) return {reloaded: false};
        this.keepReloadedResourceInSnapshot(asset);
        return {reloaded: true};
    }

    private async reloadPrefab(path: string): Promise<ReloadPrefabResult> {
        if (!this.assets.isPrefabLoaded(path)) return {reloaded: false};
        await this.options.refetchFiles?.([path]);
        await this.preload([{kind: PREFAB_ASSET_TYPE_NAME, path}]);
        this.requireSpawnablePrefab(path);
        return {reloaded: this.assets.reloadPrefab(path)};
    }

    private requireSpawnablePrefab(path: string): void {
        const document = parseSceneDocument(this.assets.loadText(path), path);
        this.world.resources.tryGet(PrefabSpawner)?.templateOf(new PrefabAsset(path, document));
    }

    private keepReloadedResourceInSnapshot(asset: Resource): void {
        const snapshot = this.snapshot;
        const resources = snapshot?.document.resources;
        const schema = this.registry.resourceByCtor(asset.constructor as ResourceCtor<Resource>);
        if (snapshot === undefined || resources === undefined || schema === undefined || resources[schema.name] === undefined) return;
        if (this.world.resources.tryGet(schema.ctor) !== asset) return;
        const fields = encodeDataAssetFields(this.registry, asset);
        this.snapshot = {...snapshot, document: {...snapshot.document, resources: {...resources, [schema.name]: fields}}};
    }

    private async setResourceField(request: SetResourceFieldRequest): Promise<SetFieldResult> {
        if (this.recordsSceneEdits()) this.requireNotFromDataAsset(request.typeName);
        await this.preloadForEdit(editedResourceAssetReferences(this.registry, request.typeName, {[request.key]: request.value}));
        const value = assignResourceField(this.world, this.registry, this.assets, request);
        this.resourceEdited(request.typeName);
        return {value};
    }

    private requireNotFromDataAsset(typeName: string): void {
        const dataAssetPath = dataAssetPathOfResource(this.world, this.registry, typeName);
        if (dataAssetPath !== undefined) {
            throw new Error(`${typeName} is loaded from the data asset ${dataAssetPath}; while editing, change it in that file, which the scene does not save`);
        }
    }

    private async addResource(request: AddResourceRequest): Promise<EditorResourceDetails> {
        this.requireEditing(`add a ${request.typeName} resource`);
        const fields = request.fields ?? NO_VALUES;
        await this.preloadForEdit(resourceAssetReferences(this.registry, request.typeName, fields));
        const added = addResource(this.world, this.registry, this.assets, request.typeName, fields);
        this.resourceEdited(request.typeName);
        return added;
    }

    private removeResource(typeName: string): EditorResourceDetails {
        this.requireEditing(`remove the ${typeName} resource`);
        const removed = removeResource(this.world, this.registry, typeName);
        this.resourceEdited(typeName);
        return removed;
    }

    private resourceEdited(typeName: string): void {
        if (!this.recordsSceneEdits()) return;
        this.sceneResources.hold(typeName);
        this.markScenesEdited([this.membership.activeSceneId()]);
    }

    private adoptCreated(created: readonly Entity[], recordIds: readonly number[]): void {
        const count = adoptedCount(created, recordIds);
        this.recordIds.adopt(created.slice(0, count), recordIds.slice(0, count));
        this.assignMissingRecordIds();
    }

    private async rememberPrefabOf(entity: Entity, documentText: string): Promise<void> {
        const document = parseSceneDocument(documentText);
        await this.preloadDocument(document);
        this.prefabs.rememberIfUnknown(this.prefabs.overridesOf(entity).sourcePath, document);
    }

    private async updatePrefabInstances(request: UpdatePrefabInstancesRequest): Promise<UpdatePrefabInstancesResult> {
        const document = parseSceneDocument(request.documentText);
        await this.preloadDocument(document);
        await this.learnUnknownPrefabs(document);
        const scopes = request.scenes;
        if (scopes === undefined) return this.instancesUpdated(request.sourcePath, this.prefabs.update(request.sourcePath, document));
        this.assignMissingRecordIds();
        const sceneOf = this.membership.sceneLookup();
        const recordIdsByScene = new Map(scopes.map(scope => [scope.sceneId, scope.recordIds]));
        const rankOf = (root: Entity) => this.recordIds.recordIdOf(root) ?? UNNUMBERED_RANK;
        const roots = this.prefabs.instancesOf(request.sourcePath).filter(root => recordIdsByScene.has(sceneOf(root))).sort((a, b) => rankOf(a) - rankOf(b));
        const synced = this.prefabs.update(request.sourcePath, document, roots);
        const createdByScene = new Map<number, Entity[]>();
        for (const {root, created} of synced) {
            const sceneId = sceneOf(root);
            let createdInScene = createdByScene.get(sceneId);
            if (createdInScene === undefined) createdByScene.set(sceneId, createdInScene = []);
            createdInScene.push(...created);
        }
        for (const [sceneId, created] of createdByScene) this.adoptCreated(created, recordIdsByScene.get(sceneId) ?? []);
        return this.instancesUpdated(request.sourcePath, synced);
    }

    private instancesUpdated(sourcePath: string, synced: readonly UpdatedPrefabInstance[]): UpdatePrefabInstancesResult {
        this.markScenesEdited(this.scenesOf(synced.filter(({wasOutdated}) => wasOutdated).map(({root}) => root)));
        for (const instance of synced) for (const notice of syncNotices(this.world, sourcePath, instance)) this.postEvent(notice);
        return {updated: synced.map(({root}) => root)};
    }

    private async readPrefab(path: string): Promise<SceneDocument | undefined> {
        try {
            await this.options.refetchFiles?.([path]);
            await this.preload([{kind: PREFAB_ASSET_TYPE_NAME, path}]);
            return parseSceneDocument(this.assets.loadText(path), path);
        } catch (error) {
            this.postEvent({kind: "notice", level: "warn", text: `The instances of ${path} do not follow it, as it could not be read: ${errorText(error)}`});
            return undefined;
        }
    }

    private async readPrefabs(paths: readonly string[]): Promise<ReadPrefab[]> {
        const documents = await Promise.all(paths.map(path => this.readPrefab(path)));
        return paths.flatMap((path, index) => {
            const document = documents[index];
            return document === undefined ? [] : [{path, document}];
        });
    }

    private async learnUnknownPrefabs(document: SceneDocument): Promise<void> {
        for (const prefab of await this.readPrefabs(prefabPathsIn(document).filter(path => !this.prefabs.knows(path)))) this.prefabs.remember(prefab.path, prefab.document);
    }

    private checkPrefabs(prefabs: readonly ReadPrefab[]): Entity[] {
        const outdated: string[] = [], withoutIds: Entity[] = [];
        for (const {path, document} of prefabs) {
            const checked = this.prefabs.check(path, document);
            if (checked.outdated.length > 0) outdated.push(path);
            withoutIds.push(...checked.withoutIds);
        }
        if (outdated.length > 0) this.postEvent({kind: "prefabsOutdated", sourcePaths: outdated});
        return withoutIds;
    }

    private checkOpenedPrefabs(prefabs: readonly ReadPrefab[], path: string | undefined, opened: readonly Entity[]): void {
        const inScene = new Set(opened);
        const withoutIds = this.checkPrefabs(prefabs).filter(entity => inScene.has(entity));
        if (withoutIds.length > 0) this.postEvent(missingPrefabIdsNotice(path ?? UNSAVED_SCENE_NAME, withoutIds.map(entity => this.world.entityManager.nameOf(entity))));
    }

    private renumberSubtree(entity: Entity, recordIds: readonly number[]): RenumberSubtreeResult {
        this.requireEditing("renumber entities");
        const saved = serializeEntities(this.world, this.registry, [requireSceneEntity(this.world, entity)]);
        if (saved.entities.length !== recordIds.length) throw new Error(`renumberSubtree: ${recordIds.length} record ids were given for a subtree of ${saved.entities.length} entities`);
        const scenes = this.scenesOf([entity]);
        this.recordIds.adopt(saved.entities, recordIds);
        this.assignMissingRecordIds();
        this.markScenesEdited(scenes);
        return {recordIds: this.recordIds.recordIdsOf(saved.entities)};
    }

    private async instantiateEntities(request: InstantiateEntitiesRequest): Promise<InstantiateEntitiesResult> {
        const document = withoutSceneMembership(parseSceneDocument(request.documentText));
        requireOneRecordIdPerRecord(request.recordIds, document, "instantiateEntities: recordIds");
        await this.learnUnknownPrefabs(document);
        await this.preloadForEdit(sceneAssetPaths(document, this.registry));
        const parent = request.parent ?? null;
        if (parent !== null) requireSceneEntity(this.world, parent);
        const instantiated = this.edit([parent ?? undefined], () => {
            const created = request.prefabSourcePath !== undefined
                ? this.prefabs.instantiate(document, request.prefabSourcePath, parent, request.siblingIndex)
                : instantiateDocument(this.world, this.registry, document, {
                    assets: this.assets,
                    parent,
                    siblingIndex: request.siblingIndex,
                    unknownComponentTypes: SKIPPED_UNKNOWN_TYPES,
                    schemaChanges: REPORTED_SCHEMA_CHANGES,
                });
            if (parent === null && request.scene !== undefined) for (const root of created.roots) this.membership.placeRoot(root, request.scene);
            if (request.recordIds !== undefined) this.recordIds.adopt(created.entities, request.recordIds);
            this.assignMissingRecordIds();
            if (request.prefabSourcePath === undefined) this.prefabs.keepEarlierVersionsOf(created.entities);
            return {roots: created.roots, entities: created.entities, recordIds: this.recordIds.recordIdsOf(created.entities), report: created.report};
        }, created => created.entities);
        return instantiated;
    }

    private listEntities(): ListEntitiesResult {
        const entities = this.listedSummaries();
        return {entities, ...this.loadedScenesState()};
    }

    private listEntityChanges(since: number | null): ListEntityChangesResult {
        const changes = this.listing.changesSince(since);
        return {...changes, ...this.loadedScenesState()};
    }

    private listedSummaries(): EditorEntitySummary[] {
        this.assignMissingRecordIds();
        return entitySummaries(this.world, this.registry, this.membership.sceneLookup(), entity => this.recordIds.recordIdOf(entity));
    }

    private loadedScenesState(): LoadedScenesState {
        return {
            scenes: this.membership.loadedScenes(),
            nextRecordIds: this.recordIds.nextRecordIds(),
            activeSceneId: this.membership.activeSceneId(),
            editedSceneIds: [...this.editedScenes],
        };
    }

    private savedDocument(document: SceneDocument, sceneId: number): string {
        const saved = withoutDataAssetResources(this.world, this.registry, withoutSceneMembership(document));
        return sceneDocumentText(this.recordIds.withNextId(saved, sceneId));
    }

    private saveWorld(sceneId: number): SaveSceneResult {
        this.assignMissingRecordIds();
        applyPresentationDerivations(this.world);
        const saved = serializeWorld(this.world, this.registry, this.recordIds.saveOptions);
        return {sceneText: this.savedDocument(saved.document, sceneId), report: saved.report, sceneId};
    }

    private saveScene(scene: EditorSceneRef | undefined): SaveSceneResult {
        if (scene === undefined) return this.saveWorld(this.membership.activeSceneId());
        const sceneId = this.savedSceneId(scene);
        this.editedScenes.delete(scene.id);
        this.editedScenes.delete(sceneId);
        return this.serializedScene(sceneId);
    }

    private readScene(scene: EditorSceneRef): ReadSceneResult {
        const startedMs = performance.now(), {sceneText} = this.serializedScene(this.membership.loadedScene(scene.id)?.id ?? scene.id);
        return {sceneText, mode: this._mode, tookMs: performance.now() - startedMs};
    }

    private serializedScene(sceneId: number): SaveSceneResult {
        const roots = this.membership.memberRoots(sceneId);
        if (roots.length === sceneRoots(this.world).length) return this.saveWorld(sceneId);
        this.assignMissingRecordIds();
        applyPresentationDerivations(this.world);
        const saved = serializeSceneRoots(this.world, this.registry, roots, sceneId === this.membership.activeSceneId(), this.recordIds.saveOptions);
        return {sceneText: this.savedDocument(saved.document, sceneId), report: saved.report, sceneId};
    }

    private savedSceneId(scene: EditorSceneRef): number {
        const path = scene.path ?? undefined;
        const loaded = this.membership.loadedScene(scene.id);
        if (loaded !== undefined) {
            if (loaded.path !== path) this.membership.renameScene(loaded.id, path);
            return loaded.id;
        }
        const holdsUnsavedRoots = scene.id === NO_SCENE_ID && this.scenes.active() === undefined && this.membership.untaggedRoots().length > 0;
        return holdsUnsavedRoots ? this.membership.createActiveScene(path).id : scene.id;
    }

    private unloadScene(sceneId: number): UnloadSceneResult {
        this.requireEditing("unload a scene");
        this.membership.adoptUntaggedRoots();
        const loaded = this.membership.loadedScene(sceneId);
        if (loaded !== undefined) this.scenes.unload(loaded);
        this.editedScenes.delete(sceneId);
        return {activeSceneId: this.membership.activeSceneId()};
    }

    private setActiveScene(scene: EditorSceneRef): SetActiveSceneResult {
        this.requireEditing("change the active scene");
        this.membership.adoptUntaggedRoots();
        const loaded = this.membership.loadedScene(scene.id);
        if (loaded === undefined) return {sceneId: this.membership.createActiveScene(scene.path ?? undefined).id};
        this.scenes.setActive(loaded);
        return {sceneId: loaded.id};
    }

    private exportSnapshot(): ExportSnapshotResult {
        const startedMs = performance.now();
        this.assignMissingRecordIds();
        applyPresentationDerivations(this.world);
        const snapshot = exportWorldSnapshot(this.world, this.registry, this.recordIds, {mode: this._mode, gameplayTicks: this.gameplayTicks, editSnapshot: this.snapshot});
        return {...snapshot, tookMs: performance.now() - startedMs};
    }

    private abandonPlay(): void {
        this.snapshot = undefined;
        this.discardPendingCommands();
        this.stop();
    }

    private replaceWorldWith(document: SceneDocument): SceneLoadResult {
        this.abandonPlay();
        const previous = sceneEntitiesInCreationOrder(this.world);
        const loaded = deserializeInto(this.world, this.registry, document, {
            assets: this.assets,
            unknownComponentTypes: SKIPPED_UNKNOWN_TYPES,
            schemaChanges: REPORTED_SCHEMA_CHANGES,
        });
// Old entities go only after the new document loaded, so a bad document leaves the scene as it was.
        destroyAllEntities(this.world, previous);
        this.recordIds.clear();
        this.editedScenes.clear();
        this.clearWorldStop();
        return loaded;
    }

    private async loadScene(request: LoadSceneRequest): Promise<LoadSceneResult> {
        const document = parseSceneDocument(request.sceneText);
        if (request.additive === true) this.requireEditing("add a scene");
        await this.preloadDocument(document);
        const prefabs = await this.readPrefabs(prefabPathsIn(document));
        if (request.additive === true) return this.addScene(document, request.path, prefabs);
        return this.changeMode(() => {
            this.abandonPlay();
            const loaded = this.scenes.loadDocument(document, {
                mode: OPENED_SCENE_MODE,
                persistentEntities: OPENED_SCENE_PERSISTENT_ENTITIES,
                path: request.path,
            });
            this.recordIds.clear();
            this.recordIds.adoptDocument(loaded.handle.id, loaded.entities, document);
            this.sceneResources.holdListed(document);
            this.sceneResources.resetUnlistedForOpenedScene(document);
            this.editedScenes.clear();
            this.clearWorldStop();
            this.checkOpenedPrefabs(prefabs, request.path, loaded.entities);
            return {entityCount: loaded.entities.length, report: loaded.report, sceneId: loaded.handle.id};
        });
    }

    private addScene(document: SceneDocument, path: string | undefined, prefabs: readonly ReadPrefab[]): LoadSceneResult {
        this.requireEditing("add a scene");
        this.membership.adoptUntaggedRoots();
        const loaded = this.scenes.loadDocument(document, {mode: ADDED_SCENE_MODE, path});
        this.recordIds.adoptDocument(loaded.handle.id, loaded.entities, document);
        this.sceneResources.holdListed(document);
        this.checkOpenedPrefabs(prefabs, path, loaded.entities);
        return {entityCount: loaded.entities.length, report: loaded.report, sceneId: loaded.handle.id};
    }

    private async importSnapshot(request: ImportSnapshotRequest): Promise<ImportSnapshotResult> {
        const document = parseSceneDocument(request.documentText);
        const editDocument = request.editSnapshotText === undefined ? undefined : parseSceneDocument(request.editSnapshotText);
        requireOneRecordIdPerRecord(request.recordIds, document, "importSnapshot: recordIds");
        if (editDocument !== undefined) requireOneRecordIdPerRecord(request.editSnapshotRecordIds, editDocument, "importSnapshot: editSnapshotRecordIds");
        await this.preloadDocument(document);
        if (editDocument !== undefined) await this.preloadDocument(editDocument);
        const prefabs = await this.readPrefabs(prefabPathsIn(editDocument ?? document));
        return this.changeMode(() => {
            const loaded = this.replaceWorldWith(document);
            if (request.recordIds !== undefined) this.recordIds.adopt(loaded.entities, request.recordIds);
            if (request.nextRecordIds !== undefined) this.recordIds.continueFrom(request.nextRecordIds);
            if (request.unlistedResources === RESET_UNLISTED_RESOURCES) this.sceneResources.removeUnlistedForSnapshot(document);
            if (request.mode === "edit") this.checkPrefabs(prefabs);
            else for (const prefab of prefabs) this.prefabs.remember(prefab.path, prefab.document);
            if (request.mode !== "edit") {
                this.emitters.end();
                this.beginSession();
                this.enterSession(request.mode);
                if (editDocument !== undefined) this.snapshot = importedEditSnapshot(editDocument, request.editSnapshotRecords, loaded.entities, request.editSnapshotRecordIds);
            }
            if (request.inCoopSession === true) endReloadedCoopSession(this.world);
            this.tickCounter.ticks = request.gameplayTicks ?? 0;
            this.assignMissingRecordIds();
            return {entities: loaded.entities, records: this.recordIds.recordRefsOf(loaded.entities), report: loaded.report};
        });
    }

    private state(): EditorServiceState {
        return {mode: this._mode, gameplayTicks: this.gameplayTicks, worldStoppedError: this.stoppedError ?? null};
    }

    private changeMode<T>(action: () => T): T {
        try {
            return action();
        } finally {
            this.postEvent({kind: "modeChanged", mode: this._mode, gameplayTicks: this.gameplayTicks});
        }
    }

    private setMode(mode: EditorMode): EditorServiceState {
        switch (mode) {
            case "edit":
                this.stop();
                break;
            case "play":
                this.play();
                break;
            case "paused":
                this.pause();
                break;
        }
        return this.state();
    }

    private requireRunningWorld(action: string): void {
        if (this.stoppedError !== undefined) {
            throw new Error(`Cannot ${action}: the world stopped (${this.stoppedError}); load a scene or import a snapshot to reset it`);
        }
    }

    private leaveEditMode(): void {
        if (this._mode !== "edit") return;
        this.emitters.end();
        this.membership.adoptUntaggedRoots();
        this.beginSession();
    }

    private beginSession(): void {
        this.assignMissingRecordIds();
        applyPresentationDerivations(this.world);
        this.snapshot = editorWorldSnapshot(this.world, this.registry, this.recordIds);
    }

    private enterSession(mode: SessionMode): void {
        if (mode === "play") this.gate.resume();
        else this.gate.suspend();
        this._mode = mode;
    }

    private play(): void {
        this.requireRunningWorld("play");
        if (this._mode === "play") return;
        this.leaveEditMode();
        this.enterSession("play");
    }

    private pause(): void {
        if (this._mode === "paused") return;
        this.leaveEditMode();
        this.enterSession("paused");
    }

    private stop(): void {
        if (this._mode === "edit") return;
        removeEveryTask(this.world);
        this.gate.suspend();
        this.options.networkServer?.close();
        this.discardPendingCommands();
        this.world.resources.getOrCreate(PlaySessions).end();
        this.world.resources.tryGet(PlayEndListeners)?.notify();
        this._mode = "edit";
        this.tickCounter.ticks = 0;
        this.blueprints.stopped();
        const snapshot = this.snapshot;
        this.snapshot = undefined;
        if (snapshot !== undefined) {
            this.restoreInPlace(snapshot);
            this.sceneResources.removeAbsentFrom(snapshot.document);
        }
        this.recreateSystemsOnStop();
        this.emitters.end();
        snapInterpolatedTransforms(this.world);
    }

    private recreateSystemsOnStop(): void {
        try {
            recreateSystems(this.world, this.options.systemsRecreatedOnStop ?? NO_RECREATED_SYSTEMS);
        } finally {
            this.gate.suspend();
        }
    }

    private step(count: number): EditorServiceState {
        this.requireRunningWorld("step");
        const quitStopsBefore = this.quitStops;
        for (let stepped = 0; stepped < count && this.keepsStepping(quitStopsBefore); stepped++) this.stepOnce();
        return this.state();
    }

    private keepsStepping(quitStopsBefore: number): boolean {
        return this.quitStops === quitStopsBefore && this.stoppedError === undefined;
    }

    private stepOnce(): void {
        this.pause();
        this.gate.resume();
        this.stepping = true;
        try {
            this.blueprints.beginTick(this.gameplayTicks + NEXT_TICK, "ignored");
            this.world.step();
        } catch (error) {
            throw adoptStackFrames(new Error(`The step failed: ${errorText(error)}`), namedFramesOf(error));
        } finally {
            this.stepping = false;
            this.gate.suspend();
        }
    }

    private stopGameplayThatQuit(): void {
        if (!this.stepping && this._mode !== "play") return;
        this.quitStops++;
        if (this.stepping) this.stop();
        else this.changeMode(() => this.stop());
    }

    private discardPendingCommands(): void {
        this.world.tryGetSystem(EntityCommandBufferSystem)?.getEntityCommandBuffer().discard();
    }

    private worldStopped(error: unknown): void {
        if (this.stoppedError !== undefined) return;
        this.stoppedError = error === undefined ? PLAIN_STOP_TEXT : errorText(error);
        this.stopLoop();
        const stack = namedFramesOf(error);
        this.postEvent(stack === undefined ? {kind: "worldStopped", error: this.stoppedError} : {kind: "worldStopped", error: this.stoppedError, stack});
    }

    private clearWorldStop(): void {
        if (this.stoppedError === undefined) return;
        this.stoppedError = undefined;
        this.startLoop();
    }

    private startLoop(): void {
        const frames = this.frames ??= this.createFrameRunner();
        frames.start();
    }

    private stopLoop(): void {
        this.frames?.stop();
    }

    private createFrameRunner(): FrameRunner {
        const world = this.world;
        const platform = world.platform;
        const now = (): number => platform.now();
        return new FrameRunner({
            now,
            scheduler: this.reportingFrameErrors(platform.frameScheduler ?? timerFrameScheduler(now)),
            barriers: world.presentationBarriers,
            presentationBacklog: world.presenterBacklogs,
            loopTiming: () => world.loopTiming,
            simulate: tickDeltaMs => this.simulateTick(tickDeltaMs),
            present: (frameDeltaMs, tickAlpha) => world.renderFrame(frameDeltaMs, tickAlpha),
            finishFrame: () => world.app?.quitAfterFrame(),
        });
    }

    private reportingFrameErrors(scheduler: FrameScheduler): FrameScheduler {
        return {
            start: (pacing, onFrame, backlog) => scheduler.start(pacing, frameTimeMs => this.runFrame(onFrame, frameTimeMs), backlog),
        };
    }

    private runFrame(onFrame: FrameCallback, frameTimeMs: number): void {
        try {
            onFrame(frameTimeMs);
            this.errorReporter.frameCompleted();
        } catch (error) {
            this.errorReporter.frameFailed(this._mode, error);
            if (this.attached && this.stoppedError === undefined) this.startLoop();
        }
        if (this.attached) this.blueprints.flush();
        this.reportFirstFrame();
    }

    private reportFirstFrame(): void {
        const listener = this.firstFrameListener;
        if (listener === undefined) return;
        this.firstFrameListener = undefined;
        listener();
    }

    private simulateTick(tickDeltaMs: number): void {
        const startedMs = performance.now();
        this.views.apply();
        this.applyGameplayGate();
        const playing = this._mode === "play";
        if (playing) this.blueprints.beginTick(this.gameplayTicks + NEXT_TICK, "armed");
        this.world.stepSimulation(tickDeltaMs);
        if (playing && this._mode === "play" && this.blueprints.hitBreakpoint) this.changeMode(() => this.pause());
        this.endFinishedTweenPreview();
        if (this._mode === "edit") this.emitters.tick(this.views.selected, tickDeltaMs);
        this.reportGameCameraChange();
        this.tickCount++;
        this.tickMsTotal += performance.now() - startedMs;
    }

    private applyGameplayGate(): void {
        if (this._mode === "play") this.gate.resume();
        else if (this.tweenPreview !== undefined) this.gate.admitOnly(isTweenSystem);
        else this.gate.suspend();
    }

    private reportGameCameraChange(): void {
        const present = this.views.hasGameCamera();
        if (present === this.reportedGameCamera) return;
        this.reportedGameCamera = present;
        this.postEvent({kind: "gameCameraChanged", present});
    }
}

export function attachEditorWorldService(
    scope: EditorServiceScope,
    world: World,
    registry: ComponentSchemaRegistry,
    options: EditorWorldServiceOptions = {},
): EditorWorldService {
    const service = new EditorWorldService(scope, world, registry, options);
    service.attach();
    return service;
}
