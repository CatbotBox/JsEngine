import type {Entity} from "../../engine/core";
import {errorFramesOf} from "../../engine/debugging/errorStack";
import {DATA_ASSET_FILE_SUFFIX} from "../../engine/scene/dataAssetDocument";
import {parseDataAssetDocumentWithSchema} from "../../engine/scene/dataAssetSchemaDocument";
import {parseSceneDocument, sceneDocumentText, sceneJsonEquals} from "../../engine/scene/sceneDocument";
import {withoutSceneMembership} from "../../engine/scene";
import type {SceneJsonObject, SceneJsonValue} from "../../engine/scene";
import {parentLookupOf, planMoves, siblingIndexIn, siblingListsOf, topmostKeys} from "../../engine/ui/tree/hierarchyDrop";
import type {DropTarget, HierarchyLink} from "../../engine/ui/tree/hierarchyDrop";
import type {
    EditorAssetTypeDescription,
    EditorBlueprintSource,
    EditorComponentDescription,
    EditorComponentDetails,
    EditorConsoleLevel,
    EditorEntityDetails,
    EditorEntitySummary,
    EditorEvent,
    EditorFieldDescription,
    EditorFieldValue,
    EditorMode,
    EditorRequest,
    EditorResourceDescription,
    EditorResourceDetails,
    EditorResultOf,
    EditorFrameInfo,
    EditorSceneRef,
    EditorServiceState,
    EditorUiViewInfo,
    EditorViewInfo,
    InstantiateEntitiesRequest,
    ListEntitiesResult,
    PaintTilesRequest,
    PaintTilesResult,
    SetFieldResult,
    SetFieldsResult,
    SetOthersSelectionRequest,
    SetSelectionRequest,
    EmitterPreviewAction,
    EmitterPreviewState,
} from "../editorProtocol";
import {dataAssetTypeOf, filesWithSuffixes} from "./assetChoices";
import {dataAssetPathProblem, dataAssetText, isCreatableDataAssetType} from "./dataAssetDrafts";
import {askForResource, createResource, manifestResourceTypes} from "./resourceCreation";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {EditorClientClosedError, EditorRequestError} from "./editorClient";
import {isSceneEditOp} from "./requestKinds";
import type {EditorNoticeLevel, EditorSession, EntityRemap} from "./editorSession";
import {EditorRefresh, EMPTY_SELECTION_DETAILS} from "./editorRefresh";
import type {SelectionDetails} from "./editorRefresh";
import type {Vector3} from "./editorCameraMath";
import type {EditorTool} from "./editorTools";
import {ConsoleLog, NOTICE_CONSOLE_LEVELS} from "./consoleLog";
import type {EditorPrompts} from "./editorPrompts";
import type {EditorStorage} from "./editorStorage";
import {ENTITY_TEMPLATE_NAMES, entityTemplateProblem, entityTemplateRequest, hasPerspectiveCamera} from "./entityTemplates";
import type {EntityTemplate} from "./entityTemplates";
import {entitySummaryLabel} from "./entityTree";
import {isInlineAssetSummary} from "./fieldValueText";
import {LatestOnly} from "./latestOnly";
import {OthersSelections} from "./othersSelections";
import {worldStoppedText} from "./playModeRules";
import {
    extractedImagePath,
    extractedImagePathProblem,
    imageExtraction,
    imageExtractionCommand,
    imageFileFormatOf,
    patternFilePathOf,
    patternInlining,
} from "./imageExtraction";
import {
    documentRootCount,
    PREFAB_INSTANCE_TYPE_NAME,
    prefabInstanceRootOf,
    withoutPrefabInstances,
} from "./prefabInstancePaths";
import {APPLY_WHILE_EDITING_REASON} from "./prefabCommands";
import {
    allProjectPaths,
    fileNameProblem,
    isImageKind,
    normalizeProjectPath,
    PREFAB_EXTENSION,
    projectFileKind,
    stemOf,
    uniqueChildPath,
} from "./projectFiles";
import type {ProjectFileKind} from "./projectFiles";
import type {ProjectEntry} from "../project/projectFileSystem";
import type {SceneViewId} from "../project/dockPanelIds";
import {isUiViewInfo} from "./uiViewNodes";
import {FileContentsCommand, FileExistenceCommand, newFileSnapshot, ObservedProjectFiles, writeFileForUndo} from "./fileUndo";
import {ApplyPrefabCommand} from "./prefabUndo";
import type {ReplacedInstances} from "./prefabUndo";
import {LoadedFileVersions} from "./loadedFileVersions";
import {DataAssetContentsCommand, ResourceFieldCommand, ResourcePresenceCommand} from "./resourceUndo";
import {writeClipPreload} from "./audioClipSettings";
import {GAME_VIEW_OPTIONS_STORAGE_KEY, gameViewOptionsText, isLayoutMaximized, parseGameViewOptions, withGameViewOption} from "./gameViewOptions";
import type {GameViewOptionChoice, GameViewOptions} from "./gameViewOptions";
import {HANDLE_MODES_STORAGE_KEY, handleModesText, parseHandleModes} from "./handleModes";
import type {HandleModes} from "./handleModes";
import {SceneDocuments} from "./sceneDocuments";
import {InspectedSubject} from "./inspectedSubject";
import {SystemSelection} from "./systemSelection";
import type {RestartPoint, TabHistory} from "./sceneDocuments";
import {parseSnapEnabled, parseSnapSteps, SNAP_ENABLED_STORAGE_KEY, SNAP_STEPS_STORAGE_KEY, snapStepsText, withSnapStep} from "./snapSteps";
import type {SnapStepChoice, SnapSteps} from "./snapSteps";
import {curveCompanionChangesOf, curveCompanionOf, isTweenTypeName, LINEAR_CURVE_COMPANION_VALUES} from "./tweenCurveCompanions";
import type {CurveCompanionChange} from "./tweenCurveCompanions";
import {
    ComponentPresenceCommand,
    CompositeCommand,
    EnabledCommand,
    EntityRefs,
    entityValueShapeOf,
    HOLDS_NO_ENTITIES,
    FieldsCommand,
    RenameCommand,
    SiblingOrderCommand,
    storedValuesOf,
    UndoStack,
} from "./undoStack";
import type {EditorRequester, EntityValueShape, FieldChange, StoredValues, UndoCommand, UndoContext, UndoGuard} from "./undoStack";
import {ExistenceCommand, recordSubtree} from "./existenceCommand";
import type {RecordedSubtree} from "./existenceCommand";
import {CreatedHandles, copiedEntityGroups} from "./entityCopies";
import type {CopiedEntities} from "./entityCopies";
import {droppedLinksStatus} from "./sceneStatusText";
import {droppedLinks, restoreLinks, storedLinksOf} from "./subtreeLinks";
import {sameTransform, transformOf} from "./entityTransforms";
import {displayNameOf, storedDisplayName, storeDisplayName} from "./displayName";
import {GUEST_TEXTS, GuestRequester} from "./guestAccess";
import type {ReadOnlyTexts} from "./guestAccess";
import {CollabRole} from "../project/collabProtocol";
import type {WorkspaceCollaboration} from "./workspaceCollaboration";
import {StashRefresh} from "./stashRefresh";
import type {StashTaken} from "./stashRefresh";
import {chosenTileSet, CREATE_TILE_MAP_LABEL, newTileMapRequest} from "./tileMapCreation";
import {TilePaint} from "./tilePaint";
import {TilesCommand} from "./tileUndo";
import {errorText} from "../../engine/debugging/errorText";

export type WorkspaceTopic =
    "entities" | "selection" | "details" | "state" | "schemas" | "status" | "document" | "sceneLoaded" | "reveal" | "inspectedFile" | "entityPick" | "openDataAsset" | "files" | "handles" | "gameCamera" | "systems"
    | "selectedSystem" | "collaborators" | "chat";

export type DragPayload =
    | {readonly kind: "entities", readonly entities: readonly Entity[]}
    | {readonly kind: "asset", readonly path: string, readonly fileKind: ProjectFileKind, readonly movedPaths: readonly string[]};

export interface AssetPlacement {
    readonly target: DropTarget<Entity>;
    readonly position?: Vector3;
}

export interface ComponentValuesClipboard {
    readonly typeName: string;
    readonly values: SceneJsonObject;
}

export interface WorkspaceStatus {
    readonly level: EditorNoticeLevel;
    readonly text: string;
}

export const DEFAULT_ENTITY_NAME = "Entity";
export const ERROR_REPEAT_SUPPRESSION_MS = 5000;
export const MAX_SELECTION_BOUNDS = 64;

const OTHERS_SELECTIONS_TOPICS: readonly WorkspaceTopic[] = ["collaborators", "entities"];
const NOTHING_CARRIED_OVER: EntityRemap = new Map();
const LOCAL_POSITION_TYPE_NAME = "LocalPosition";
const LOCAL_POSITION_KEY = "xyz";
const RENDER_MESH_TYPE_NAME = "RenderMesh";
const RENDER_MESH_KEY = "mesh";
const SPRITE_TYPE_NAME = "Sprite";
const SPRITE_KEY = "image";
const UNSAFE_FILE_NAME_CHARACTERS = /[\\/:*?"<>|\u0000-\u001f]/g;
const SAFE_REPLACEMENT = "_";
const NO_VALUES: SceneJsonObject = {};
const NO_COST_MS = 0;
const NO_EMITTER_PLAYS: EmitterPreviewState = {emitters: 0, paused: false};
const ENTITY_PICK_HINT = "Click an entity in the Scene view to pick it (Esc cancels)";
const ENTITY_PICK_SCENE_VIEW_HINT = "The Scene view is hidden while the game view is maximized: stop the game and click an entity in the Scene view to pick it (Esc cancels)";
const DATA_ASSETS_FOLDER = "assets";
const PREFAB_ENTITIES_KEY = "entities";
const APPLY_PREFAB_LABEL = "Apply Prefab";
const REVERT_PREFAB_LABEL = "Revert Prefab";
const UPDATE_PREFAB_LABEL = "Update Prefab Instances";
const NO_FIELDS: readonly EditorFieldDescription[] = [];

interface EntityPick {
    finish(entity: Entity | undefined): void;
}

interface SceneFrameListener {
    readonly view: SceneViewId;
    readonly listener: (info: EditorViewInfo) => void;
}

type ServiceStateUpdate = Pick<EditorServiceState, "mode"> & {readonly worldStoppedError?: string | null};

export function changedPathsOfKind(paths: readonly string[], kind: ProjectFileKind): string[] {
    return [...new Set(paths.map(normalizeProjectPath))].filter(path => projectFileKind(path) === kind);
}

function instanceCountText(count: number): string {
    return count === 1 ? "1 instance" : `${count} instances`;
}

function replacedInstances(label: string, before: readonly RecordedSubtree[], after: readonly RecordedSubtree[]): ReplacedInstances {
    return {before: new ExistenceCommand(label, before, false), after: new ExistenceCommand(label, after, true)};
}

function samePosition(a: SceneJsonValue, b: Vector3): boolean {
    return Array.isArray(a) && a.length === b.length && a.every((value, index) => value === b[index]);
}

function sendableValue(value: EditorFieldValue): SceneJsonValue | undefined {
    return isInlineAssetSummary(value) ? undefined : value as SceneJsonValue;
}

function sendableValues(fields: {readonly [key: string]: EditorFieldValue}): Record<string, SceneJsonValue> {
    const values: Record<string, SceneJsonValue> = {};
    for (const [key, value] of Object.entries(fields)) {
        const sendable = sendableValue(value);
        if (sendable !== undefined) values[key] = sendable;
    }
    return values;
}

function valueShapesOf(fields: readonly EditorFieldDescription[]): Map<string, EntityValueShape> {
    return new Map(fields.map(field => [field.key, entityValueShapeOf(field)]));
}

export function safeFileStem(name: string): string {
    const replaced = name.replace(UNSAFE_FILE_NAME_CHARACTERS, SAFE_REPLACEMENT).trim();
    return replaced.length === 0 || fileNameProblem(replaced) !== undefined ? DEFAULT_ENTITY_NAME : replaced;
}

export interface EditorWorkspaceServices {
    readonly storage: EditorStorage;
    readonly prompts: EditorPrompts;
    readonly consoleLog?: ConsoleLog;
}

interface PlaceInScene {
    readonly parent: Entity | null;
    readonly scene?: EditorSceneRef;
}

export class EditorWorkspace implements UndoContext {
    public readonly consoleLog: ConsoleLog;
    public readonly refresh: EditorRefresh;
    public readonly scenes: SceneDocuments;
    public readonly files: ObservedProjectFiles;
    public readonly fileVersions = new LoadedFileVersions();
    public readonly systems: SystemSelection;
    public readonly tilePaint = new TilePaint(this);
    public readonly collaboration: WorkspaceCollaboration | undefined;
    public readonly othersSelections: OthersSelections;
    public displayName: string | null;
    public mode: EditorMode = "edit";
    public unsavedFiles: readonly string[] = [];
    public tweenPreviewing = false;
    public emitterPreview: EmitterPreviewState = NO_EMITTER_PLAYS;
    public tool: EditorTool = "move";
    public snapSteps: SnapSteps;
    public snapEnabled: boolean;
    public handleModes: HandleModes;
    public gameViewOptions: GameViewOptions;
    public worldStoppedError: string | null = null;
    public gameCameraMissing = false;
    public schemas = new Map<string, EditorComponentDescription>();
    public resourceSchemas = new Map<string, EditorResourceDescription>();
    public assetTypes = new Map<string, EditorAssetTypeDescription>();
    public entities: readonly EditorEntitySummary[] = [];
    public selection: readonly Entity[] = [];
    public selectionDetails: SelectionDetails = EMPTY_SELECTION_DETAILS;
    public entitySystemsPanelShown = false;
    public drag: DragPayload | undefined;
    public entityClipboard: CopiedEntities | undefined;
    public componentClipboard: ComponentValuesClipboard | undefined;
    public status: WorkspaceStatus = {level: "info", text: ""};
    public revealedPath: string | undefined;
    public inspectedFile: ProjectEntry | undefined;
    public readonly inspected = new InspectedSubject();
    public openedDataAsset: string | undefined;
    public closed = false;
    private summaries = new Map<Entity, EditorEntitySummary>();
    private queue: Promise<void> = Promise.resolve();
    private readonly listeners = new Map<WorkspaceTopic, Set<() => void>>();
    private readonly sceneFrameListeners = new Set<SceneFrameListener>();
    private readonly uiFrameListeners = new Set<(info: EditorUiViewInfo) => void>();
    private readonly selectionSender = new LatestOnly();
    private unsubscribeEvents: () => void = () => undefined;
    private lastError: {readonly text: string, readonly timeMs: number} | undefined;
    private schemasRequested = false;
    private loadedSchemasKey: string | undefined;
    private entityPick: EntityPick | undefined;
    private guestRequester: GuestRequester | undefined;
    private readonly prefabsChangedInPlay = new Set<string>();
    private readonly stashes: StashRefresh;

    public constructor(private currentSession: EditorSession, private readonly services: EditorWorkspaceServices) {
        this.consoleLog = services.consoleLog ?? new ConsoleLog();
        this.snapSteps = parseSnapSteps(services.storage.read(SNAP_STEPS_STORAGE_KEY));
        this.snapEnabled = parseSnapEnabled(services.storage.read(SNAP_ENABLED_STORAGE_KEY));
        this.handleModes = parseHandleModes(services.storage.read(HANDLE_MODES_STORAGE_KEY));
        this.gameViewOptions = parseGameViewOptions(services.storage.read(GAME_VIEW_OPTIONS_STORAGE_KEY));
        this.displayName = storedDisplayName(services.storage);
        this.scenes = new SceneDocuments(this, services, currentSession.project.startScene, () => this.createHistory());
        this.files = new ObservedProjectFiles(() => this.currentSession.files, {
            moved: (from, to) => this.fileMoved(from, to),
            removed: path => {
                this.fileVersions.forget(path);
                this.scenes.pathDeleted(path);
            },
            written: (path, version) => this.fileVersions.remember(path, version),
            updated: paths => this.scenes.updatedOnDisk(paths).catch(error => this.reportError(error)),
            changed: () => this.emit("files"),
        });
        this.refresh = new EditorRefresh({
            client: () => this.client,
            selection: () => this.selection,
            wantsEntitySystems: () => this.entitySystemsPanelShown,
            instanceRootOf: entity => prefabInstanceRootOf(entity, candidate => this.summaries.get(candidate)),
            showListing: listing => this.showListing(listing),
            showSelectionDetails: details => {
                this.selectionDetails = details;
                this.requestUnknownSchemas(details.details);
                this.emit("details");
            },
            dropMissingFromSelection: missing => this.replaceSelection(this.selection.filter(entity => !missing.has(entity))),
            reportError: error => this.reportError(error),
            sessionClosed: () => this.sessionClosed(),
        });
        this.stashes = new StashRefresh({changes: () => this.changesSeen(), ready: () => this.canStash(), take: () => this.takeStash()});
        this.systems = new SystemSelection({client: () => this.client, emit: topic => this.emit(topic), reportError: error => this.reportError(error)});
        this.othersSelections = new OthersSelections({
            workspace: this,
            storage: services.storage,
            send: entities => this.requestReportingErrors({op: "setOthersSelection", entities}),
        });
        for (const topic of OTHERS_SELECTIONS_TOPICS) this.on(topic, () => this.othersSelections.refresh());
        this.subscribeEvents();
        this.collaboration = currentSession.collaboration?.attach(this);
    }

    public get client(): EditorRequester {
        const client = this.collaboration?.requester ?? this.currentSession.client;
        if (!this.readOnly) return client;
        if (this.guestRequester?.inner !== client) this.guestRequester = new GuestRequester(client, this.readOnlyTexts);
        return this.guestRequester;
    }

    public get readOnly(): boolean {
        return this.currentSession.role === CollabRole.Guest;
    }

    public get readOnlyTexts(): ReadOnlyTexts {
        return this.currentSession.readOnlyTexts ?? GUEST_TEXTS;
    }

    public refusedForGuest(): boolean {
        if (!this.readOnly) return false;
        this.notice("warn", this.readOnlyTexts.refusal);
        return true;
    }

    public get session(): EditorSession {
        return this.currentSession;
    }

    public get prompts(): EditorPrompts {
        return this.services.prompts;
    }

    public get undo(): UndoStack {
        return this.scenes.activeTab.history.undo;
    }

    public get refs(): EntityRefs {
        return this.scenes.activeTab.history.refs;
    }

    public get undoGuard(): UndoGuard | undefined {
        return this.collaboration?.undoGuard;
    }

    public get recording(): boolean {
        return this.mode === "edit";
    }

    public get sceneViewShown(): boolean {
        return !isLayoutMaximized(this.gameViewOptions, this.mode);
    }

    public get selectedSystem(): string | undefined {
        return this.systems.selected;
    }

    public get primary(): Entity | undefined {
        return this.selection[this.selection.length - 1];
    }

    public get pickingEntity(): boolean {
        return this.entityPick !== undefined;
    }

    public get selectionHasTween(): boolean {
        const known = this.knownTypeNames();
        return this.selectionDetails.details.some(details => details.components.some(component => isTweenTypeName(component.typeName, known)));
    }

    public summaryOf(entity: Entity): EditorEntitySummary | undefined {
        return this.summaries.get(entity);
    }

    public detailsOf(entity: Entity): EditorEntityDetails | undefined {
        return this.selectionDetails.details.find(details => details.entity === entity);
    }

    public links(): HierarchyLink<Entity>[] {
        return this.entities.map(summary => ({entity: summary.entity, parent: summary.parent, siblingIndex: summary.siblingIndex}));
    }

    public on(topic: WorkspaceTopic, listener: () => void): () => void {
        let set = this.listeners.get(topic);
        if (set === undefined) this.listeners.set(topic, set = new Set());
        set.add(listener);
        return () => set!.delete(listener);
    }

    public onSceneFrame(view: SceneViewId, listener: (info: EditorViewInfo) => void): () => void {
        const entry: SceneFrameListener = {view, listener};
        this.sceneFrameListeners.add(entry);
        return () => this.sceneFrameListeners.delete(entry);
    }

    public onUiFrame(listener: (info: EditorUiViewInfo) => void): () => void {
        const entry = (info: EditorUiViewInfo): void => listener(info);
        this.uiFrameListeners.add(entry);
        return () => this.uiFrameListeners.delete(entry);
    }

    public emit(topic: WorkspaceTopic): void {
        for (const listener of this.listeners.get(topic) ?? []) listener();
    }

    public log(level: EditorConsoleLevel, text: string, timeMs: number = Date.now(), stack?: string, blueprintOrNone?: EditorBlueprintSource): void {
        this.consoleLog.add(level, text, timeMs, stack, blueprintOrNone);
    }

    public notice(level: EditorNoticeLevel, text: string, stack?: string): void {
        this.log(NOTICE_CONSOLE_LEVELS[level], text, Date.now(), stack);
        this.status = {level, text};
        this.emit("status");
    }

    public reportError(error: unknown): void {
        if (error instanceof EditorClientClosedError) {
            if (isSceneEditOp(error.op)) this.scenes.editUnfinished();
            this.sessionClosed();
            return;
        }
        if (this.closed) return;
        const text = errorText(error);
        const now = Date.now();
        if (this.lastError !== undefined && this.lastError.text === text && now - this.lastError.timeMs < ERROR_REPEAT_SUPPRESSION_MS) return;
        this.lastError = {text, timeMs: now};
        this.notice("error", text, errorFramesOf(error));
    }

    public request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>> {
        return this.client.request(request);
    }

    public fileMoved(from: string, to: string): void {
        this.fileVersions.moved(from, to);
        this.scenes.pathRenamed(from, to);
    }

    public setUnsavedFiles(paths: readonly string[]): void {
        if (paths.length === this.unsavedFiles.length && paths.every((path, index) => path === this.unsavedFiles[index])) return;
        this.unsavedFiles = paths;
        this.emit("document");
    }

    public run<T>(work: () => Promise<T>): Promise<T | undefined> {
        const result = this.queue.then(() => this.refresh.editing(work));
        this.queue = result.then(() => undefined, () => undefined);
        return result.catch(error => {
            this.reportError(error);
            return undefined;
        });
    }

    public async keepShownScene(): Promise<void> {
        await this.stashes.flush();
        await this.markEditedScenes();
        await this.readEdits().catch(error => this.reportError(error));
    }

    public async markEditedScenes(): Promise<void> {
        await this.run(() => this.canStash() ? this.scenes.markShownEdits() : Promise.resolve());
    }

    public readEdits(): Promise<number> {
        const reading = this.queue.then(() => this.canStash() ? this.scenes.readEdits() : NO_COST_MS);
        this.queue = reading.then(() => undefined, () => undefined);
        return reading;
    }

    public keepShownSceneSoon(): void {
        this.stashes.soon();
    }

    public whenIdle(action: () => void): void {
        this.queue = this.queue.then(action, action);
    }

    public async start(): Promise<void> {
        await this.loadSchemas();
        this.refresh.start();
        this.systems.polling.start();
        this.stashes.start();
        if (this.readOnly) this.notice("info", this.readOnlyTexts.notice);
    }

    public stop(): void {
        this.stashes.stop();
        this.refresh.stop();
        this.systems.polling.stop();
        this.unsubscribeEvents();
        this.collaboration?.detach();
    }

    public async replaceSession(session: EditorSession, remap: EntityRemap): Promise<void> {
        await this.adoptSession(session, remap);
        await this.scenes.bringBackShown();
    }

    public async startInNewWorld(session: EditorSession, point: RestartPoint): Promise<void> {
        const shown = this.scenes.shownScenes();
        this.mode = "edit";
        await this.adoptSession(session, NOTHING_CARRIED_OVER);
        await this.scenes.reopen(shown, point);
        this.collaboration?.editingResumed();
    }

    private async adoptSession(session: EditorSession, remap: EntityRemap): Promise<void> {
        this.cancelEntityPick();
        this.unsubscribeEvents();
        this.currentSession = session;
        this.refresh.worldReplaced();
        this.scenes.sessionAdopted(session);
        this.collaboration?.sessionReplaced();
        this.closed = false;
        this.gameCameraMissing = false;
        this.subscribeEvents();
        this.tweenPreviewing = false;
        this.emitterPreview = NO_EMITTER_PLAYS;
        this.tilePaint.forget();
        this.refresh.setTweenPreviewing(false);
        this.refs.remap(remap);
        this.selection = this.selection.map(entity => remap.get(entity)).filter((entity): entity is Entity => entity !== undefined);
        this.sendSelection();
        this.othersSelections.worldReplaced();
        this.selectionDetails = EMPTY_SELECTION_DETAILS;
        this.worldStoppedError = null;
        this.emit("selection");
        this.emit("state");
        this.emit("gameCamera");
        this.loadedSchemasKey = undefined;
        await this.loadSchemas();
        this.refresh.setMode(this.mode);
        this.refresh.start();
        this.refresh.refreshAll();
        this.systems.polling.stop();
        this.systems.polling.start();
        this.stashes.forget();
        this.stashes.start();
    }

    public async loadSchemas(): Promise<void> {
        try {
            const [described, {assetTypes}] = await Promise.all([this.request({op: "describeSchemas"}), this.request({op: "describeAssetTypes"})]);
            const key = JSON.stringify([described, assetTypes]);
            if (key === this.loadedSchemasKey) return;
            this.loadedSchemasKey = key;
            this.schemas = new Map(described.components.map(schema => [schema.typeName, schema]));
            this.resourceSchemas = new Map(described.resources.map(schema => [schema.typeName, schema]));
            this.assetTypes = new Map(assetTypes.map(type => [type.name, type]));
            this.emit("schemas");
        } catch (error) {
            this.reportError(error);
        }
    }

    public select(entities: readonly Entity[]): void {
        const unique = [...new Set(entities)];
        if (unique.length > 0) this.inspected.followScene();
        if (unique.length === this.selection.length && unique.every((entity, index) => entity === this.selection[index])) {
            if (unique.length > 0) this.selectSystem(undefined);
            return;
        }
        this.replaceSelection(unique, () => {
            if (unique.length === 0) return;
            this.inspectFile(undefined);
            this.selectSystem(undefined);
        });
    }

    private replaceSelection(entities: readonly Entity[], beforeAnnouncing: () => void = () => undefined): void {
        this.selection = entities;
        this.sendSelection();
        beforeAnnouncing();
        this.emit("selection");
        this.refresh.selectionChanged();
    }

    public showEntitySystemsPanel(shown: boolean): void {
        if (shown === this.entitySystemsPanelShown) return;
        this.entitySystemsPanelShown = shown;
        if (shown) this.refresh.selectionChanged();
    }

    public inspectFile(entry: ProjectEntry | undefined): void {
        if (entry !== undefined) this.inspected.followScene();
        this.updateInspectedFile(entry);
    }

    public updateInspectedFile(entry: ProjectEntry | undefined): void {
        if (entry === this.inspectedFile) return;
        this.inspectedFile = entry;
        if (entry !== undefined) {
            this.select([]);
            this.selectSystem(undefined);
        }
        this.emit("inspectedFile");
    }

    public selectSystem(name: string | undefined): void {
        if (name !== undefined) this.inspected.followScene();
        if (name === this.systems.selected) return;
        if (name !== undefined) this.inspectFile(undefined);
        this.systems.select(name);
    }

    public toggleSelected(entity: Entity): void {
        this.select(this.selection.includes(entity) ? this.selection.filter(selected => selected !== entity) : [...this.selection, entity]);
    }

    public setTool(tool: EditorTool): void {
        if (this.tool === tool) return;
        this.tool = tool;
        this.emit("state");
    }

    public setSnapStep(choice: SnapStepChoice): void {
        this.snapSteps = withSnapStep(this.snapSteps, choice);
        this.services.storage.write(SNAP_STEPS_STORAGE_KEY, snapStepsText(this.snapSteps));
        this.emit("state");
    }

    public setSnapEnabled(enabled: boolean): void {
        this.snapEnabled = enabled;
        this.services.storage.write(SNAP_ENABLED_STORAGE_KEY, String(enabled));
        this.emit("state");
    }

    public setHandleModes(modes: HandleModes): void {
        this.handleModes = modes;
        this.services.storage.write(HANDLE_MODES_STORAGE_KEY, handleModesText(modes));
        this.emit("state");
    }

    public setDisplayName(text: string): void {
        if (displayNameOf(text) === this.displayName) return;
        this.displayName = storeDisplayName(this.services.storage, text);
        this.collaboration?.rename(this.displayName);
        this.emit("state");
    }

    public setGameViewOption(choice: GameViewOptionChoice): void {
        this.gameViewOptions = withGameViewOption(this.gameViewOptions, choice);
        this.services.storage.write(GAME_VIEW_OPTIONS_STORAGE_KEY, gameViewOptionsText(this.gameViewOptions));
        this.emit("state");
    }

    public setOthersSelectionsShown(shown: boolean): void {
        this.othersSelections.setShown(shown);
        this.emit("state");
    }

    public reveal(path: string): void {
        this.revealedPath = path;
        this.emit("reveal");
    }

    public entitiesRecreated(remap: EntityRemap): void {
        this.refs.rebindHandles(remap);
        const selection = this.selection.map(entity => remap.get(entity) ?? entity);
        if (selection.some((entity, index) => entity !== this.selection[index])) this.replaceSelection(selection);
    }

    public worldReplaced(): void {
        this.tilePaint.forget();
        this.cancelEntityPick();
        this.worldStoppedError = null;
        this.select([]);
        this.emit("sceneLoaded");
        this.emit("state");
        void this.loadSchemas();
    }

    public applyServiceState(state: ServiceStateUpdate): void {
        const modeChanged = state.mode !== this.mode;
        this.mode = state.mode;
        if (state.worldStoppedError !== undefined) this.worldStoppedError = state.worldStoppedError;
        this.refresh.setMode(state.mode);
        if (modeChanged && state.mode === "edit") {
            this.refresh.refreshAll();
            void this.scenes.reloadPendingFromDisk();
            void this.updateInstancesOf([...this.prefabsChangedInPlay]);
            this.prefabsChangedInPlay.clear();
            this.collaboration?.editingResumed();
        }
        if (state.mode === "play") this.cancelEntityPick();
        this.emit("state");
    }

    public pickEntity(): Promise<Entity | undefined> {
        this.cancelEntityPick();
        return new Promise(resolve => {
            this.entityPick = {
                finish: entity => {
                    this.entityPick = undefined;
                    this.emit("entityPick");
                    resolve(entity);
                },
            };
            this.emit("entityPick");
            this.notice("info", this.sceneViewShown ? ENTITY_PICK_HINT : ENTITY_PICK_SCENE_VIEW_HINT);
        });
    }

    public finishEntityPick(entity: Entity): void {
        this.entityPick?.finish(entity);
    }

    public cancelEntityPick(): void {
        this.entityPick?.finish(undefined);
    }

    public async assetChoices(assetType: string): Promise<string[]> {
        const type = this.assetTypes.get(assetType);
        if (type === undefined) return [];
        const files = this.currentSession.files;
        const paths = filesWithSuffixes(await files.list(), type.fileSuffixes);
        if (!type.dataAsset) return [...type.builtInPaths, ...paths];
        const typed = await Promise.all(paths.map(async path => {
            try {
                return dataAssetTypeOf(await files.readText(path)) === assetType ? path : undefined;
            } catch {
                return undefined;
            }
        }));
        return [...type.builtInPaths, ...typed.filter((path): path is string => path !== undefined)];
    }

    public async setClipPreload(clipPath: string, preload: boolean): Promise<boolean> {
        const written = await this.run(async () => {
            this.record(await writeClipPreload(this.files, clipPath, preload));
            return true;
        });
        return written === true;
    }

    public openDataAsset(path: string): void {
        this.openedDataAsset = normalizeProjectPath(path);
        this.emit("openDataAsset");
    }

    public dataAssetTypeNames(): string[] {
        return [...this.assetTypes.values()]
            .filter(type => type.dataAsset && isCreatableDataAssetType(this.resourceSchemas.get(type.name)))
            .map(type => type.name)
            .sort((a, b) => a.localeCompare(b));
    }

    public async createDataAsset(typeName: string, path: string): Promise<boolean> {
        const created = await this.run(async () => {
            const {fields} = await this.request({op: "defaultResourceFields", typeName});
            const text = dataAssetText({type: typeName}, fields);
            await this.files.write(path, text);
            this.record(new FileExistenceCommand(`Create ${typeName} Data Asset`, [newFileSnapshot(path, text)], true));
            this.reveal(path);
            this.openDataAsset(path);
            this.notice("info", `Created the ${typeName} data asset ${path}`);
            return true;
        });
        return created === true;
    }

    public async askAndCreateDataAsset(typeName: string, folder: string = DATA_ASSETS_FOLDER): Promise<string | undefined> {
        const existing = allProjectPaths(await this.currentSession.files.list());
        const path = await this.services.prompts.askForText({
            title: `New ${typeName} data asset`,
            label: "File path in the project",
            initialValue: uniqueChildPath(existing, folder, typeName, DATA_ASSET_FILE_SUFFIX),
            confirmText: "Create",
            validate: value => dataAssetPathProblem(value, existing),
        });
        if (path === undefined) return undefined;
        const normalized = normalizeProjectPath(path.trim());
        return await this.createDataAsset(typeName, normalized) ? normalized : undefined;
    }

    public async askAndCreateResource(folder: string = DATA_ASSETS_FOLDER): Promise<string | undefined> {
        if (this.refusedForGuest()) return undefined;
        const files = this.currentSession.files;
        const manifestText = await files.readText(PROJECT_MANIFEST_FILE).catch(() => "");
        const takenTypeNames = new Set([...this.schemas.keys(), ...this.resourceSchemas.keys(), ...this.assetTypes.keys(), ...manifestResourceTypes(manifestText)]);
        const request = await askForResource(this.services.prompts, {existingPaths: allProjectPaths(await files.list()), takenTypeNames, folder});
        if (request === undefined) return undefined;
        const created = await this.run(async () => {
            this.record(await createResource(this.files, request));
            this.reveal(request.path);
            this.openDataAsset(request.path);
            this.notice("info", `Created the ${request.typeName} resource ${request.path} and listed it in ${PROJECT_MANIFEST_FILE}`);
            return true;
        });
        return created === true ? request.path : undefined;
    }

    public async reloadDataAssets(paths: readonly string[]): Promise<void> {
        for (const path of changedPathsOfKind(paths, "dataAsset")) {
            await this.run(async () => {
                const {reloaded} = await this.request({op: "reloadDataAsset", path});
                if (reloaded) this.log("info", `Reloaded the data asset ${path}`);
            });
        }
    }

    public async reloadPrefabs(paths: readonly string[]): Promise<void> {
        for (const path of changedPathsOfKind(paths, "prefab")) {
            await this.run(async () => {
                const {reloaded} = await this.request({op: "reloadPrefab", path});
                if (reloaded) this.log("info", `Reloaded the prefab ${path}`);
            });
        }
    }

    public setResourceField(typeName: string, key: string, value: SceneJsonValue, coalesceKey?: string): Promise<SetFieldResult | undefined> {
        if (this.refusedForGuest()) return Promise.resolve(undefined);
        return this.run(async () => {
            if (!this.recording) return this.request({op: "setResourceField", typeName, key, value});
            const current = await this.request({op: "getResource", typeName});
            if (current.dataAssetPath !== null) return this.setDataAssetField(current.dataAssetPath, typeName, key, value, coalesceKey);
            const result = await this.request({op: "setResourceField", typeName, key, value});
            const before = current.fields[key];
            if (before !== undefined && !isInlineAssetSummary(before)) {
                const entityShape = this.resourceValueShapes(typeName).get(key) ?? HOLDS_NO_ENTITIES;
                this.record(ResourceFieldCommand.record(this.refs, `Edit ${typeName}.${key}`, {typeName, key, before: before as SceneJsonValue, after: value, entityShape}), coalesceKey);
            }
            return result;
        });
    }

    public async addResource(typeName: string): Promise<boolean> {
        const added = await this.run(async () => {
            const details = await this.request({op: "addResource", typeName});
            this.record(new ResourcePresenceCommand(`Add ${typeName}`, typeName, this.storedResourceFields(details), true));
            return true;
        });
        return added === true;
    }

    public async removeResource(typeName: string): Promise<boolean> {
        const removed = await this.run(async () => {
            const details = await this.request({op: "removeResource", typeName});
            this.record(new ResourcePresenceCommand(`Remove ${typeName}`, typeName, this.storedResourceFields(details), false));
            return true;
        });
        return removed === true;
    }

    private async setDataAssetField(path: string, typeName: string, key: string, value: SceneJsonValue, coalesceKey: string | undefined): Promise<SetFieldResult> {
        const before = (await this.files.read(path)).slice();
        const document = parseDataAssetDocumentWithSchema(new TextDecoder().decode(before), path);
        const after = new TextEncoder().encode(dataAssetText(document, {...document.fields, [key]: value}));
        await this.files.write(path, after);
        try {
            await this.request({op: "reloadDataAsset", path});
        } catch (error) {
            await this.files.write(path, before);
            throw error;
        }
        this.record(new DataAssetContentsCommand(new FileContentsCommand(`Edit ${typeName}.${key}`, path, before, after)), coalesceKey);
        const reloaded = await this.request({op: "getResource", typeName});
        return {value: reloaded.fields[key] ?? value};
    }

    public async toggleTweenPreview(): Promise<void> {
        await this.run(async () => {
            const result = this.tweenPreviewing
                ? await this.request({op: "stopTweenPreview"})
                : await this.request({op: "startTweenPreview", entities: this.selection});
            this.applyTweenPreview(result.previewing);
        });
    }

    public async controlEmitterPreview(action: EmitterPreviewAction): Promise<void> {
        await this.run(async () => {
            this.emitterPreview = await this.request({op: "controlEmitterPreview", action});
        });
    }

    public async undoLast(): Promise<void> {
        if (!this.recording) {
            this.notice("warn", "Undo is not available while the game runs; stop it first");
            return;
        }
        await this.run(async () => {
            await this.stopTweenPreviewFirst();
            this.scenes.leavingHistoryPosition();
            await this.undo.undo();
            await this.scenes.historyMoved();
        });
    }

    public async redoLast(): Promise<void> {
        if (!this.recording) {
            this.notice("warn", "Redo is not available while the game runs; stop it first");
            return;
        }
        await this.run(async () => {
            await this.stopTweenPreviewFirst();
            this.scenes.leavingHistoryPosition();
            await this.undo.redo();
            await this.scenes.historyMoved();
        });
    }

    public async jumpToHistory(depth: number): Promise<void> {
        if (!this.recording) {
            this.notice("warn", "The undo history is not available while the game runs; stop it first");
            return;
        }
        const history = this.undo;
        await this.run(async () => {
            await this.stopTweenPreviewFirst();
            if (this.undo !== history) return;
            this.scenes.leavingHistoryPosition();
            await history.jumpTo(depth);
            await this.scenes.historyMoved();
        });
    }

    public endGesture(coalesceKey: string): void {
        this.whenIdle(() => this.undo.closeCoalescing(coalesceKey));
    }

    public record(command: UndoCommand, coalesceKey?: string): void {
        if (!this.recording) return;
        this.scenes.leavingHistoryPosition();
        this.undo.push(command, coalesceKey);
    }

    public async createEmpty(parent: Entity | null): Promise<void> {
        await this.run(async () => {
            const created = await this.request(parent === null ? {op: "createEntity", name: DEFAULT_ENTITY_NAME} : {op: "createEntity", name: DEFAULT_ENTITY_NAME, parent});
            await this.recordCreation(parent === null ? "Create Empty" : "Create Empty Child", [created.entity]);
            this.select([created.entity]);
        });
    }

    public templateProblem(template: EntityTemplate): string | undefined {
        return entityTemplateProblem(template, new Set(this.schemas.keys()));
    }

    public async createFromTemplate(template: EntityTemplate): Promise<void> {
        await this.run(async () => {
            const context = {knownTypeNames: new Set(this.schemas.keys()), perspective: hasPerspectiveCamera(this.entities)};
            const created = await this.request(entityTemplateRequest(template, context));
            await this.recordCreation(`Create ${ENTITY_TEMPLATE_NAMES[template]}`, [created.entity]);
            this.select([created.entity]);
        });
    }

    public async createTileMap(): Promise<void> {
        const tileSetPath = await chosenTileSet(this).catch(error => this.reportError(error));
        if (tileSetPath === undefined) return;
        await this.run(async () => {
            const created = await this.request(newTileMapRequest(tileSetPath, new Set(this.schemas.keys())));
            await this.recordCreation(CREATE_TILE_MAP_LABEL, [created.entity]);
            this.select([created.entity]);
        });
    }

    public async destroy(entities: readonly Entity[]): Promise<void> {
        if (entities.length === 0) return;
        await this.run(async () => {
            const links = await this.freshLinks();
            const roots = topmostKeys(entities, parentLookupOf(links));
            const subtrees = this.recording ? await this.captureSubtrees(roots, links) : [];
            const destroyed = new Set<Entity>();
            for (const root of roots) for (const entity of (await this.request({op: "destroyEntity", entity: root})).destroyed) destroyed.add(entity);
            if (subtrees.length > 0) {
                for (const subtree of subtrees) for (const ref of subtree.entities) this.refs.markDead(ref);
                this.record(new ExistenceCommand(roots.length === 1 ? "Delete" : `Delete ${roots.length} entities`, subtrees, false));
            }
            this.select(this.selection.filter(entity => !destroyed.has(entity)));
        });
    }

    public async duplicate(entities: readonly Entity[]): Promise<void> {
        if (entities.length === 0) return;
        await this.run(async () => {
            const links = await this.freshLinks();
            const parentOf = parentLookupOf(links), siblings = siblingListsOf(links);
            const originals = topmostKeys(entities, parentOf);
            const copies = await copiedEntityGroups(this, originals.map(original => [original]));
            const created = new CreatedHandles();
            const roots: Entity[] = [];
            for (const [index, original] of originals.entries()) {
                const parent = parentOf(original) ?? null;
                const siblingIndex = siblingIndexIn(siblings, parent, original) + 1;
                const {documentText, entities: copied} = copies[index];
                const result = await this.request({op: "instantiateEntities", documentText, siblingIndex, ...this.besideEntity(original, parent)});
                created.add(copied, result);
                siblings.get(parent)!.splice(siblingIndex, 0, result.roots[0]);
                roots.push(result.roots[0]);
            }
            for (const {links: outgoing} of copies) await restoreLinks(this, outgoing, created.handleOr());
            await this.recordCreation("Duplicate", roots);
            this.select(roots);
        });
    }

    public async copy(entities: readonly Entity[]): Promise<boolean> {
        if (entities.length === 0) return false;
        const copied = await this.run(async () => {
            const roots = topmostKeys(entities, parentLookupOf(this.links()));
            [this.entityClipboard] = await copiedEntityGroups(this, [roots]);
            this.notice("info", `Copied ${roots.length === 1 ? "1 entity" : `${roots.length} entities`}`);
            return true;
        });
        return copied === true;
    }

    public async cut(entities: readonly Entity[]): Promise<void> {
        if (await this.copy(entities)) await this.destroy(entities);
    }

    public async paste(): Promise<void> {
        const copied = this.entityClipboard;
        if (copied === undefined) return;
        await this.run(async () => {
            const {documentText} = copied;
            const anchor = this.primary === undefined ? undefined : this.summaries.get(this.primary);
            const result = await this.request(anchor === undefined
                ? {op: "instantiateEntities", documentText}
                : {op: "instantiateEntities", documentText, siblingIndex: anchor.siblingIndex + 1, ...this.besideEntity(anchor.entity, anchor.parent)});
            await this.freshLinks();
            const {roots} = result;
            const sceneId = this.summaries.get(roots[0])?.sceneId;
            const created = new CreatedHandles();
            created.add(copied.entities, result);
            const linked = created.handleOr(ref => this.refs.holds(ref) && this.summaries.get(ref.handle)?.sceneId === sceneId ? ref.handle : null);
            await restoreLinks(this, copied.links, linked);
            await this.recordCreation("Paste", roots);
            const dropped = droppedLinks(copied.links, linked);
            if (dropped.length > 0) this.notice("warn", droppedLinksStatus(dropped));
            this.select(roots);
        });
    }

    public async rename(entity: Entity, name: string | null): Promise<void> {
        await this.run(async () => {
            const before = (await this.request({op: "getEntity", entity})).name;
            if (before === name) return;
            await this.request({op: "renameEntity", entity, name});
            this.record(new RenameCommand("Rename", this.refs.refOf(entity), before, name));
        });
    }

    public async setEnabled(entities: readonly Entity[], enabled: boolean): Promise<void> {
        await this.run(async () => {
            const commands: UndoCommand[] = [];
            for (const entity of entities) {
                const before = this.summaries.get(entity)?.enabled ?? !enabled;
                await this.request({op: "setEnabled", entity, enabled});
                if (before !== enabled) commands.push(new EnabledCommand(enabled ? "Enable" : "Disable", this.refs.refOf(entity), before, enabled));
            }
            if (commands.length > 0) this.record(commands.length === 1 ? commands[0] : new CompositeCommand(commands[0].label, commands));
        });
    }

    public async reparent(entities: readonly Entity[], target: DropTarget<Entity>): Promise<void> {
        if (this.refusedForGuest()) return;
        await this.run(async () => {
            const links = await this.freshLinks();
            const parentOf = parentLookupOf(links);
            const order = new Map(links.map((link, index) => [link.entity, index]));
            const dragged = topmostKeys(entities, parentOf).sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
            const plan = planMoves(siblingListsOf(links), dragged, target);
            if (plan.moves.length === 0) return;
            const moved = plan.moves.map(move => move.entity);
            const before = await Promise.all(moved.map(entity => transformOf(this, entity)));
            for (const move of plan.moves) await this.request({op: "setParent", entity: move.entity, parent: move.parent, siblingIndex: move.siblingIndex});
            const after = await Promise.all(moved.map(entity => transformOf(this, entity)));
            const transforms = moved.map((entity, index) => ({entity, before: before[index], after: after[index]})).filter(change => !sameTransform(change.before, change.after));
            this.record(SiblingOrderCommand.record(this.refs, dragged.length === 1 ? "Reparent" : `Reparent ${dragged.length} entities`, plan, transforms));
        });
    }

    public setFields(changes: readonly FieldChange[], label: string, coalesceKey?: string): Promise<SetFieldsResult | undefined> {
        if (this.refusedForGuest()) return Promise.resolve(undefined);
        return this.run(() => this.changeFields(changes, label, coalesceKey));
    }

    public paintTiles(tiles: Omit<PaintTilesRequest, "op">, label: string, coalesceKey?: string): Promise<PaintTilesResult | undefined> {
        if (this.refusedForGuest()) return Promise.resolve(undefined);
        return this.run(async () => {
            const painted = await this.request({op: "paintTiles", ...tiles}), {replaced} = painted;
            if (replaced.length > 0) this.record(new TilesCommand(label, this.refs.refOf(tiles.entity), replaced), coalesceKey);
            return painted;
        });
    }

    public async addComponent(entities: readonly Entity[], typeName: string, values: SceneJsonObject = NO_VALUES, coalesceKey?: string): Promise<void> {
        await this.run(async () => {
            const commands: UndoCommand[] = [];
            for (const entity of entities) {
                const details = await this.request({op: "getEntity", entity});
                if (details.components.some(component => component.typeName === typeName)) continue;
                const added = await this.request({op: "addComponent", entity, typeName, values});
                const component = added.components.find(candidate => candidate.typeName === typeName);
                commands.push(new ComponentPresenceCommand(`Add ${typeName}`, this.refs.refOf(entity), typeName, this.storedComponentValues(component), true));
            }
            if (commands.length > 0) this.record(commands.length === 1 ? commands[0] : new CompositeCommand(commands[0].label, commands), coalesceKey);
        });
    }

    public async removeComponent(entities: readonly Entity[], typeName: string): Promise<void> {
        await this.run(async () => {
            const companion = curveCompanionOf(typeName, this.knownTypeNames());
            const label = `Remove ${typeName}`;
            const commands: UndoCommand[] = [];
            for (const entity of entities) {
                const details = await this.request({op: "getEntity", entity});
                const component = details.components.find(candidate => candidate.typeName === typeName);
                if (component === undefined) continue;
                await this.request({op: "removeComponent", entity, typeName});
                commands.push(new ComponentPresenceCommand(label, this.refs.refOf(entity), typeName, this.storedComponentValues(component), false));
                commands.push(...await this.removeCurveCompanion(details, companion, label));
            }
            if (commands.length > 0) this.record(commands.length === 1 ? commands[0] : new CompositeCommand(commands[0].label, commands));
        });
    }

    public async resetComponent(entities: readonly Entity[], typeName: string): Promise<void> {
        if (this.refusedForGuest()) return;
        await this.run(async () => {
            try {
                const changes = await this.resetChangesOf(entities, typeName);
                if (changes.length > 0) await this.changeFields(changes, `Reset ${typeName}`);
            } catch (error) {
                throw error instanceof EditorRequestError ? error.explaining(`Could not reset ${typeName}`) : error;
            }
        });
    }

    public copyComponentValues(component: EditorComponentDetails): void {
        this.componentClipboard = {typeName: component.typeName, values: sendableValues(component.fields)};
        this.notice("info", `Copied the values of ${component.typeName}`);
    }

    public async pasteComponentValues(entities: readonly Entity[], typeName: string): Promise<void> {
        const clipboard = this.componentClipboard;
        if (clipboard === undefined || clipboard.typeName !== typeName) return;
        const changes: FieldChange[] = [];
        const shapes = this.entityValueShapes(typeName);
        for (const entity of entities) {
            const component = this.detailsOf(entity)?.components.find(candidate => candidate.typeName === typeName);
            if (component === undefined) continue;
            for (const [key, after] of Object.entries(clipboard.values)) {
                const before = component.fields[key];
                if (before === undefined) continue;
                changes.push({entity, typeName, key, before: before as SceneJsonValue, after, entityShape: shapes.get(key) ?? HOLDS_NO_ENTITIES});
            }
        }
        if (changes.length > 0) await this.setFields(changes, `Paste ${typeName} values`);
    }

    public async instantiateAsset(path: string, placement: AssetPlacement): Promise<void> {
        if (this.refusedForGuest()) return;
        const kind = projectFileKind(path);
        await this.run(async () => {
            const links = await this.freshLinks();
            const parent = placement.target.parent;
            const before = placement.target.before;
            const siblingIndex = before === null ? undefined : siblingIndexIn(siblingListsOf(links), parent, before);
            let root: Entity;
            if (kind === "prefab") {
                const documentText = await this.currentSession.files.readText(path);
                const request: InstantiateEntitiesRequest = siblingIndex === undefined
                    ? {op: "instantiateEntities", documentText, parent, prefabSourcePath: path}
                    : {op: "instantiateEntities", documentText, parent, siblingIndex, prefabSourcePath: path};
                const created = await this.request(request);
                root = created.roots[0];
            } else if (kind === "mesh" || isImageKind(kind)) {
                const created = await this.request(parent === null ? {op: "createEntity", name: stemOf(path)} : {op: "createEntity", name: stemOf(path), parent});
                root = created.entity;
                if (kind === "mesh") await this.request({op: "addComponent", entity: root, typeName: RENDER_MESH_TYPE_NAME, values: {[RENDER_MESH_KEY]: {path}}});
                else await this.request({op: "addComponent", entity: root, typeName: SPRITE_TYPE_NAME, values: {[SPRITE_KEY]: {path}}});
                if (siblingIndex !== undefined) await this.request({op: "setParent", entity: root, parent, siblingIndex});
            } else {
                throw new Error(`${path} is not a mesh, image or prefab, so it cannot become an entity`);
            }
            if (placement.position !== undefined) await this.placeAt(root, placement.position);
            await this.recordCreation(`Create ${stemOf(path)}`, [root]);
            this.select([root]);
        });
    }

    public async createPrefab(entity: Entity, folder: string): Promise<void> {
        if (!this.recording) {
            this.notice("warn", "Prefabs can only be created while editing; stop the game first");
            return;
        }
        await this.run(async () => {
            const files = this.currentSession.files;
            const serialized = await this.request({op: "serializeEntities", entities: [entity]});
            const prefabDocument = withoutSceneMembership(withoutPrefabInstances(parseSceneDocument(serialized.documentText)));
            if (documentRootCount(prefabDocument) !== 1) throw new Error("A prefab needs exactly one root entity");
            const documentText = sceneDocumentText(prefabDocument);
            const summary = this.summaries.get(entity);
            const stem = safeFileStem(summary === undefined ? DEFAULT_ENTITY_NAME : entitySummaryLabel(summary));
            const path = uniqueChildPath(allProjectPaths(await files.list()), folder, stem, PREFAB_EXTENSION);
            await files.write(path, documentText);
            const links = await this.freshLinks();
            const parent = links.find(link => link.entity === entity)?.parent ?? null;
            const [previous] = await this.captureSubtrees([entity], links);
            await this.request({op: "destroyEntity", entity});
            for (const ref of previous.entities) this.refs.markDead(ref);
            const recordIds = serialized.recordIds;
            const created = await this.request(previous.scene === undefined
                ? {op: "instantiateEntities", documentText, parent, siblingIndex: previous.siblingIndex, prefabSourcePath: path, recordIds}
                : {op: "instantiateEntities", documentText, parent, siblingIndex: previous.siblingIndex, prefabSourcePath: path, scene: previous.scene, recordIds});
            const replaced = new CreatedHandles();
            replaced.add(previous.entities, created);
            await restoreLinks(this, previous.links, replaced.handleOr());
            const root = created.roots[0];
            const [instance] = await this.captureSubtrees([root], await this.freshLinks());
            this.record(new CompositeCommand("Create Prefab", [new ExistenceCommand("Create Prefab", [previous], false), new ExistenceCommand("Create Prefab", [instance], true)]));
            this.select([root]);
            this.reveal(path);
            this.notice("info", `Created prefab ${path}`);
        });
    }

    public async extractInlineImage(entity: Entity, typeName: string, key: string): Promise<string | undefined> {
        const current = await this.run(() => this.request({op: "getField", entity, typeName, key}));
        if (current === undefined) return undefined;
        const format = imageFileFormatOf(current.value);
        if (format === undefined) {
            this.notice("warn", `${typeName}.${key} does not hold an inline image`);
            return undefined;
        }
        const summary = this.summaries.get(entity);
        const existing = allProjectPaths(await this.files.list());
        const chosen = await this.services.prompts.askForText({
            title: `Extract ${typeName}.${key} to a ${format.title} file`,
            label: "File path in the project",
            initialValue: extractedImagePath(existing, safeFileStem(summary === undefined ? DEFAULT_ENTITY_NAME : entitySummaryLabel(summary)), format),
            confirmText: "Extract",
            validate: value => extractedImagePathProblem(value, existing, format),
        });
        if (chosen === undefined) return undefined;
        const path = normalizeProjectPath(chosen.trim());
        return this.run(async () => {
            if (!this.recording) throw new Error("Images can only be extracted while editing; stop the game first");
            const {value} = await this.request({op: "getField", entity, typeName, key});
            const extraction = imageExtraction(entity, typeName, key, value, path, format);
            const problem = extractedImagePathProblem(path, allProjectPaths(await this.files.list()), format);
            if (problem !== undefined) throw new Error(problem);
            for (const file of extraction.files) await this.files.write(file.path, file.contents);
            try {
                await this.applyFieldChanges([extraction.change]);
            } catch (error) {
                for (const file of extraction.files) await this.files.remove(file.path);
                throw error;
            }
            this.record(imageExtractionCommand(this.refs, `Extract ${typeName}.${key}`, extraction));
            this.reveal(path);
            this.notice("info", `Extracted ${typeName}.${key} to ${path}`);
            return path;
        });
    }

    public async inlinePatternFile(entity: Entity, typeName: string, key: string): Promise<void> {
        await this.run(async () => {
            if (!this.recording) throw new Error("Pattern files can only be inlined while editing; stop the game first");
            const {value} = await this.request({op: "getField", entity, typeName, key});
            const path = patternFilePathOf(value);
            if (path === undefined) throw new Error(`${typeName}.${key} does not name a sprite pattern file`);
            const change = patternInlining(entity, typeName, key, path, await this.currentSession.files.readText(path));
            await this.applyFieldChanges([change]);
            this.record(FieldsCommand.record(this.refs, `Inline ${typeName}.${key}`, [change]));
            this.notice("info", `Inlined ${path} into ${typeName}.${key}`);
        });
    }

    public async editProjectFile(path: string, label: string, edit: (text: string) => string): Promise<boolean> {
        const edited = await this.run(async () => {
            const normalized = normalizeProjectPath(path);
            const before = await this.files.read(normalized);
            const text = new TextDecoder().decode(before);
            const editedText = edit(text);
            if (editedText === text) return true;
            const after = new TextEncoder().encode(editedText);
            await this.files.write(normalized, after);
            this.record(new FileContentsCommand(label, normalized, before, after));
            return true;
        });
        return edited === true;
    }

    public async openProjectFile(path: string): Promise<void> {
        const normalized = normalizeProjectPath(path);
        try {
            const entry = (await this.files.list()).find(candidate => candidate.kind === "file" && normalizeProjectPath(candidate.path) === normalized);
            if (entry === undefined) {
                this.notice("warn", `${normalized} is not in the project`);
                return;
            }
            this.reveal(normalized);
            this.inspectFile(entry);
        } catch (error) {
            this.reportError(error);
        }
    }

    public async applyPrefab(root: Entity): Promise<void> {
        if (!this.recording) {
            this.notice("warn", APPLY_WHILE_EDITING_REASON);
            return;
        }
        await this.run(async () => {
            const {sourcePath} = await this.request({op: "getPrefabOverrides", entity: root});
            const {documentText, entities} = await this.request({op: "applyPrefabInstance", entity: root});
            const instances = await this.topmostInstancesOf(sourcePath);
            const before = await this.captureSubtrees(instances, this.links());
            const beforeOrNone = await this.currentSession.files.readText(sourcePath).catch(() => undefined);
            const file = await writeFileForUndo(this.files, APPLY_PREFAB_LABEL, sourcePath, documentText);
            await this.request({op: "setField", entity: root, typeName: PREFAB_INSTANCE_TYPE_NAME, key: PREFAB_ENTITIES_KEY, value: entities.map(({entity, id}) => ({entity, id}))});
            const {updated} = await this.request({op: "updatePrefabInstances", sourcePath, documentText});
            const after = await this.captureSubtrees(instances, await this.freshLinks());
            this.record(new ApplyPrefabCommand(APPLY_PREFAB_LABEL, file, {sourcePath, beforeOrNone, after: documentText}, replacedInstances(APPLY_PREFAB_LABEL, before, after)));
            this.notice("info", `Applied overrides to ${sourcePath} (${instanceCountText(updated.length)} updated)`);
        });
    }

    public async revertPrefab(root: Entity): Promise<void> {
        await this.run(async () => {
            await this.recordingReplaced(REVERT_PREFAB_LABEL, [root], () => this.request({op: "revertPrefabInstance", entity: root}));
        });
    }

    public async updateInstancesOf(paths: readonly string[]): Promise<void> {
        if (this.readOnly) return;
        if (!this.recording) {
            for (const path of paths) this.prefabsChangedInPlay.add(path);
            return;
        }
        for (const sourcePath of paths) await this.run(() => this.updateInstances(sourcePath));
    }

    private async updateInstances(sourcePath: string): Promise<void> {
        const instances = await this.topmostInstancesOf(sourcePath);
        if (instances.length === 0) return;
        const documentText = await this.currentSession.files.readText(sourcePath);
        const {outdated} = await this.request({op: "checkPrefabInstances", sourcePath, documentText});
        if (outdated.length === 0) return;
        const changed = await this.recordingReplaced(UPDATE_PREFAB_LABEL, instances, () => this.request({op: "updatePrefabInstances", sourcePath, documentText}));
        if (changed === 0) return;
        this.notice("info", `Updated ${instanceCountText(changed)} of ${sourcePath}`);
    }

    private async topmostInstancesOf(sourcePath: string): Promise<Entity[]> {
        const links = await this.freshLinks();
        return topmostKeys(this.entities.filter(summary => summary.prefabSourcePath === sourcePath).map(summary => summary.entity), parentLookupOf(links));
    }

    private async recordingReplaced(label: string, roots: readonly Entity[], change: () => Promise<unknown>): Promise<number> {
        const before = this.recording ? await this.captureSubtrees(roots, await this.freshLinks()) : [];
        await change();
        if (before.length === 0) return 0;
        const after = await this.captureSubtrees(roots, await this.freshLinks());
        const isChanged = (_: RecordedSubtree, index: number) => before[index].documentText !== after[index].documentText;
        const replaced = replacedInstances(label, before.filter(isChanged), after.filter(isChanged));
        const count = after.filter(isChanged).length;
        if (count > 0) this.record(new CompositeCommand(label, [replaced.before, replaced.after]));
        return count;
    }

    public entityValueShapes(typeName: string): Map<string, EntityValueShape> {
        return valueShapesOf(this.schemas.get(typeName)?.fields ?? NO_FIELDS);
    }

    public resourceValueShapes(typeName: string): Map<string, EntityValueShape> {
        return valueShapesOf(this.resourceSchemas.get(typeName)?.fields ?? NO_FIELDS);
    }

    private createHistory(): TabHistory {
        const undo = new UndoStack(this);
        undo.onChange(() => this.emit("state"));
        return {undo, refs: new EntityRefs()};
    }

    private async placeAt(entity: Entity, position: Vector3): Promise<void> {
        const details = await this.request({op: "getEntity", entity});
        const local = details.components.find(component => component.typeName === LOCAL_POSITION_TYPE_NAME)?.fields[LOCAL_POSITION_KEY];
        if (local === undefined || samePosition(local as SceneJsonValue, position)) return;
        await this.request({op: "setFields", edits: [{entity, typeName: LOCAL_POSITION_TYPE_NAME, key: LOCAL_POSITION_KEY, value: [...position]}]});
    }

    private async changeFields(changes: readonly FieldChange[], label: string, coalesceKey?: string): Promise<SetFieldsResult> {
        const companions = curveCompanionChangesOf(changes, this.knownTypeNames());
        const added = await this.applyCurveCompanionChanges(companions.filter(companion => companion.present));
        let result: SetFieldsResult;
        try {
            result = await this.applyFieldChanges(changes);
        } catch (error) {
            for (const command of [...added].reverse()) await command.undo(this);
            throw error;
        }
        const removed = await this.applyCurveCompanionChanges(companions.filter(companion => !companion.present));
        const recordable = changes.filter(change => !isInlineAssetSummary(change.before as EditorFieldValue));
        const fields: UndoCommand[] = recordable.length > 0 ? [FieldsCommand.record(this.refs, label, recordable)] : [];
        const commands = [...added, ...fields, ...removed];
        if (commands.length === 1) this.record(commands[0], coalesceKey);
        else if (commands.length > 1) this.record(new CompositeCommand(label, commands), coalesceKey);
        return result;
    }

    private async resetChangesOf(entities: readonly Entity[], typeName: string): Promise<FieldChange[]> {
        const {fields: defaults} = await this.request({op: "defaultComponentFields", typeName});
        const shapes = this.entityValueShapes(typeName), changes: FieldChange[] = [];
        for (const entity of entities) {
            const component = (await this.request({op: "getEntity", entity})).components.find(candidate => candidate.typeName === typeName);
            if (component === undefined) continue;
            for (const [key, after] of Object.entries(defaults)) {
                const shown = component.fields[key];
                if (shown === undefined) continue;
                const before = isInlineAssetSummary(shown) ? (await this.request({op: "getField", entity, typeName, key})).value : shown;
                if (!sceneJsonEquals(before, after)) changes.push({entity, typeName, key, before, after, entityShape: shapes.get(key) ?? HOLDS_NO_ENTITIES});
            }
        }
        return changes;
    }

    private async applyFieldChanges(changes: readonly FieldChange[]): Promise<SetFieldsResult> {
        const batched = changes.filter(change => change.typeName !== "Parent");
        const values: EditorFieldValue[] = [];
        if (batched.length > 0) {
            const result = await this.request({op: "setFields", edits: batched.map(change => ({entity: change.entity, typeName: change.typeName, key: change.key, value: change.after}))});
            values.push(...result.values);
        }
        for (const change of changes) {
            if (change.typeName !== "Parent") continue;
            values.push((await this.request({op: "setField", entity: change.entity, typeName: change.typeName, key: change.key, value: change.after})).value);
        }
        return {values};
    }

    private knownTypeNames(): ReadonlySet<string> {
        return new Set(this.schemas.keys());
    }

    private async applyCurveCompanionChanges(changes: readonly CurveCompanionChange[]): Promise<UndoCommand[]> {
        const commands: UndoCommand[] = [];
        for (const change of changes) {
            const details = await this.request({op: "getEntity", entity: change.entity});
            const current = details.components.find(component => component.typeName === change.typeName);
            if (change.present === (current !== undefined)) continue;
            const ref = this.refs.refOf(change.entity);
            if (current !== undefined) {
                await this.request({op: "removeComponent", entity: change.entity, typeName: change.typeName});
                commands.push(new ComponentPresenceCommand(`Remove ${change.typeName}`, ref, change.typeName, this.storedComponentValues(current), false));
                continue;
            }
            const added = await this.request({op: "addComponent", entity: change.entity, typeName: change.typeName, values: LINEAR_CURVE_COMPANION_VALUES});
            const companion = added.components.find(component => component.typeName === change.typeName);
            commands.push(new ComponentPresenceCommand(`Add ${change.typeName}`, ref, change.typeName, this.storedComponentValues(companion), true));
        }
        return commands;
    }

    private async removeCurveCompanion(details: EditorEntityDetails, companionTypeName: string | undefined, label: string): Promise<UndoCommand[]> {
        const companion = details.components.find(component => component.typeName === companionTypeName);
        if (companionTypeName === undefined || companion === undefined) return [];
        await this.request({op: "removeComponent", entity: details.entity, typeName: companionTypeName});
        return [new ComponentPresenceCommand(label, this.refs.refOf(details.entity), companionTypeName, this.storedComponentValues(companion), false)];
    }

    private async stopTweenPreviewFirst(): Promise<void> {
        if (this.tweenPreviewing) this.applyTweenPreview((await this.request({op: "stopTweenPreview"})).previewing);
    }

    private applyTweenPreview(previewing: boolean): void {
        if (previewing === this.tweenPreviewing) return;
        this.tweenPreviewing = previewing;
        this.refresh.setTweenPreviewing(previewing);
        if (!previewing) {
            this.refresh.refreshAll();
            this.collaboration?.editingResumed();
        }
        this.emit("state");
    }

    private storedComponentValues(component: EditorComponentDetails | undefined): StoredValues {
        const values = component !== undefined && component.inspectable ? sendableValues(component.fields) : {};
        return storedValuesOf(this.refs, values, component === undefined ? new Map() : this.entityValueShapes(component.typeName));
    }

    private storedResourceFields(details: EditorResourceDetails): StoredValues {
        return storedValuesOf(this.refs, sendableValues(details.fields), this.resourceValueShapes(details.typeName));
    }

    private async freshLinks(): Promise<HierarchyLink<Entity>[]> {
        this.showListing(await this.request({op: "listEntities"}));
        return this.links();
    }

    private besideEntity(entity: Entity, parent: Entity | null): PlaceInScene {
        const sceneId = this.summaries.get(entity)?.sceneId;
        return parent === null && sceneId !== undefined ? {parent, scene: this.scenes.sceneRefFor(sceneId)} : {parent};
    }

    private async captureSubtrees(roots: readonly Entity[], links: readonly HierarchyLink<Entity>[]): Promise<RecordedSubtree[]> {
        const lists = siblingListsOf(links);
        const linkOf = new Map(links.map(link => [link.entity, link]));
        const captured = await this.request({op: "captureEntities", groups: roots.map(root => [root])});
        return captured.groups.map(({documentText, entities, recordIds, links: entityLinks}, index) => {
            const root = roots[index];
            const parent = linkOf.get(root)?.parent ?? null;
            return recordSubtree(this.refs, {
                root,
                entitiesInCreationOrder: entities,
                recordIds,
                documentText,
                siblingIndex: siblingIndexIn(lists, parent, root),
                ...this.besideEntity(root, parent),
                links: storedLinksOf(this.refs, entityLinks, this),
            });
        });
    }

    private async recordCreation(label: string, roots: readonly Entity[]): Promise<void> {
        if (!this.recording || roots.length === 0) return;
        const subtrees = await this.captureSubtrees(roots, await this.freshLinks());
        this.record(new ExistenceCommand(label, subtrees, true));
    }

    private showListing(listing: ListEntitiesResult): void {
        const scenesBefore = this.scenes.worldScenes;
        this.scenes.acceptListing(listing);
        if (listing.entities !== this.entities || this.scenes.worldScenes !== scenesBefore) {
            this.entities = listing.entities;
            this.summaries = new Map(listing.entities.map(summary => [summary.entity, summary]));
            this.emit("entities");
        }
        this.othersSelections.entitiesListed();
    }

    private requestUnknownSchemas(details: readonly EditorEntityDetails[]): void {
        if (this.schemasRequested) return;
        const unknown = details.some(entity => entity.components.some(component => !this.schemas.has(component.typeName)));
        if (!unknown) return;
        this.schemasRequested = true;
        void this.loadSchemas().finally(() => this.schemasRequested = false);
    }

    private subscribeEvents(): void {
        const session = this.currentSession;
        const stopEvents = session.events.onEvent(event => this.receive(event));
        const stopSceneFrames = session.sceneFrames?.onFrameInfo(info => this.receiveSceneFrame(info));
        this.unsubscribeEvents = () => {
            stopEvents();
            stopSceneFrames?.();
        };
    }

    private receiveSceneFrame(info: EditorFrameInfo): void {
        if (isUiViewInfo(info)) {
            for (const listener of [...this.uiFrameListeners]) listener(info);
            return;
        }
        for (const entry of [...this.sceneFrameListeners]) if (entry.view === info.view) entry.listener(info);
    }

    private sendSelection(): void {
        const entities = this.selection.slice(0, MAX_SELECTION_BOUNDS);
        this.selectionSender.run(() => this.requestReportingErrors({op: "setSelection", entities}));
    }

    private async requestReportingErrors(request: SetSelectionRequest | SetOthersSelectionRequest): Promise<void> {
        try {
            await this.request(request);
        } catch (error) {
            this.reportError(error);
        }
    }

    private receive(event: EditorEvent): void {
        switch (event.kind) {
            case "console":
                this.log(event.level, event.text, event.timeMs, event.stack, event.blueprint);
                return;
            case "notice":
                this.notice(event.level, event.text);
                return;
            case "prefabsOutdated":
                void this.updateInstancesOf(event.sourcePaths);
                return;
            case "worldStopped":
                this.worldStoppedError = event.error;
                this.notice("error", worldStoppedText(event.error), event.stack);
                this.emit("state");
                return;
            case "modeChanged":
                this.applyServiceState(event);
                return;
            case "gameCameraChanged":
                this.gameCameraMissing = !event.present;
                this.emit("gameCamera");
                return;
            case "tweenPreviewChanged":
                this.applyTweenPreview(event.previewing);
                return;
            case "emitterPreviewChanged":
                this.emitterPreview = {emitters: event.emitters, paused: event.paused};
                return;
        }
    }

    public changesSeen(): number {
        return this.currentSession.client.changesRequested + this.scenes.versionsRemembered;
    }

    private canStash(): boolean {
        return !this.closed && this.mode === "edit" && !this.tweenPreviewing && this.scenes.showsWorld && this.collaboration?.settled !== false;
    }

    private async takeStash(): Promise<StashTaken | undefined> {
        const taking = this.queue.then(async () => {
            if (!this.canStash()) return undefined;
            const changes = this.changesSeen();
            const costMs = await this.scenes.stashShown().catch(error => this.reportError(error));
            return {changes, costMs: costMs ?? NO_COST_MS};
        });
        this.queue = taking.then(() => undefined);
        return taking;
    }

    private sessionClosed(): void {
        if (this.closed) return;
        this.closed = true;
        this.cancelEntityPick();
        this.stashes.stop();
        this.refresh.stop();
        this.systems.polling.stop();
        this.emit("state");
    }
}
