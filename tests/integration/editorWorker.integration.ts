import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "fs";
import {join, resolve} from "path";
import {Key, NO_MODIFIERS} from "../../src/engine/input";
import type {Entity} from "../../src/engine/core";
import {errorText} from "../../src/engine/debugging/errorText";
import {AUDIO_OPCODES, LOOPING, PLAY_FIELDS} from "../../src/engine/audio/audioCommands";
import {HostCommands} from "../../src/engine/hostCommands";
import {HOST_COMMAND_SCOPE_OPCODES} from "../../src/engine/hostCommands/hostCommandScopeNames";
import {MemoryHostCommandPlayer} from "../../src/engine/testing/memoryHostCommandPlayer";
import type {PlayedHostCommand} from "../../src/engine/testing/memoryHostCommandPlayer";
import type {SceneJsonValue} from "../../src/engine/scene";
import type {
    EditorBlueprintTraceEvent,
    EditorEntityDetails,
    EditorEntitySummary,
    EditorEvent,
    EditorGameCameraChangedEvent,
    EditorRequest,
    EditorResultOf,
    EditorView,
    ListEntitiesResult,
} from "../../src/editor/editorProtocol";
import {FIRST_SCENE_ENTITY_ID, parseSceneDocument, SCENE_DOCUMENT_VERSION, SCENE_INSTANCE_COMPONENT_NAME} from "../../src/engine/scene";
import type {SceneEntityRecord} from "../../src/engine/scene";
import type {ProjectServer} from "../../src/editor/desktop";
import {HttpProjectFileSystem} from "../../src/editor/project/httpProjectFileSystem";
import type {ProjectEventSource} from "../../src/editor/project/httpProjectFileSystem";
import {sameGameTarget} from "../../src/editor/project/editorSettings";
import type {GameTarget} from "../../src/editor/project/editorSettings";
import {isBuildSuccess} from "../../src/editor/project/projectServerApi";
import type {BuildProjectResult, OpenProjectResult} from "../../src/editor/project/projectServerApi";
import {importSnapshotRequest} from "../../src/editor/model/hotReload";
import {ProjectSceneViews} from "../../src/editor/model/projectSceneViews";
import type {ProjectWorker} from "../../src/editor/model/projectWorker";
import {ProjectWorldFrames} from "../../src/editor/model/projectWorldFrames";
import type {ProjectWorldFrame, ProjectWorldSurface} from "../../src/editor/model/projectWorldFrames";
import {worldMessageFieldsOf} from "../../src/editor/model/projectWorldMessages";
import {PROJECT_WORLD_RUN_MODE} from "../../src/editor/model/projectWorldSession";
import {ProjectWorldWorker} from "../../src/editor/model/projectWorldWorker";
import {entityRemapOf, recordIdsOfRecords} from "../../src/editor/model/snapshotEntityPairing";
import {FIRST_SCENE_VIEW} from "../../src/editor/project/dockPanelIds";
import {STARTER_SCENE_FILE} from "../../src/editor/project/newProjectTemplates";
import type {ProjectEntry} from "../../src/editor/project/projectFileSystem";
import {PREFAB_EXTENSION, SCENE_EXTENSION} from "../../src/editor/model/projectFiles";
import type {RenderBackendKind} from "../../src/engine/rendering/renderBackend";
import {HALF} from "../../src/engine/math/units";
import {createBuildingProjectServer, postJson, serverFetch} from "../support/editorProjectServer";
import type {ServerFetch} from "../support/editorProjectServer";
import {sleep, waiterWithin} from "../support/waiting";
import {expect, finishTest, skipFile} from "../support/integrationReport";

const ROOT = resolve(__dirname, "..", "..");
const DIST_FLAG = "--dist";
const NO_SERVER_EVENTS: ProjectEventSource = {on: () => () => undefined};
const VIEW_SIZES: Readonly<Record<RenderBackendKind, ViewSizes>> = {
    cells: {game: {width: 80, height: 24}, scene: {width: 60, height: 20}},
    pixels: {game: {width: 640, height: 384}, scene: {width: 480, height: 320}},
    gpu: {game: {width: 640, height: 384}, scene: {width: 480, height: 320}},
};
const EDITOR_FRAME_INTERVAL_MS = 16;
const MODULE_WORKER: WorkerOptions = {type: "module"};
const READY_MESSAGE_TYPE = "ready";
const AUDIO_PROJECT_PATH = "demo/audio";
const BEEP_KEY = Key.Space;
const HUM_KEY = Key.M;
const NOT_STARTED_TEXT = "the project's world has not started";
const TIMEOUT_MS = 20_000;
const POLL_INTERVAL_MS = 10;
const FRAME_ARRIVAL_WINDOW_MS = 300;
const SAVED_SCENE_PATH = "scenes/saved.scene.json";
const EDIT_FRAMES_AFTER_KEY = 10;
const PLAYER_NAME = "cross1";
const CAMERA_NAME = "cameraEntity";
const MESH_RENDER_SETTINGS_RESOURCE = "MeshRenderSettings";
const MESH_RENDER_SETTINGS_PATH = "assets/meshRender.asset.json";
const CELL_RENDER_SETTINGS_RESOURCE = "CellRenderSettings";
const PIXEL_RENDER_SETTINGS_RESOURCE = "PixelRenderSettings";
const SPRITE_PIXEL_PASS_SETTINGS_RESOURCE = "SpritePixelPassSettings";
const MESH_PIXEL_PASS_SETTINGS_RESOURCE = "MeshPixelPassSettings";
const PLAYER_EDITED_XYZ = [2, 1, 0];
const PLAYER_MOVED_X = 3;
const CAMERA_EDITED_XYZ = [0, 1, -12];
const CAMERA_PAUSED_XYZ = [5, 5, 5];
const X_COMPONENT = 0;
const MOVED_PLAYER_XYZ = [4, 2, 0];
const PREFAB_PATH = "prefabs/cross.prefab.json";
const ADDED_SCENE_PATH = "scenes/added.scene.json";
const ADDED_ROOT_NAME = "addedRoot";
const MADE_IN_ADDED_NAME = "madeInAddedScene";
const DEMO_2D_PREFAB_PATH = "prefabs/pixel.prefab.json";
const PREFAB_TAB_ROOT_NAME = "pixel";
const PREFAB_TAB_EDITED_XYZ = [1, 2, 0];
const NO_SCENE = 0;
const ADDED_SCENE_TEXT = JSON.stringify({
    format: "jsengine-scene",
    version: SCENE_DOCUMENT_VERSION,
    entities: [{id: 1, name: ADDED_ROOT_NAME, enabled: true, components: {LocalPosition: {xyz: [0, 0, 0]}}}],
});
const OVERRIDDEN_TINT = "#123456";
const UPDATED_OPACITY = 0.5;
const AXES = 3;
const BOUNDS_SETTLE_FRAMES = 3;

const SWARM_STATE_RESOURCE = "SwarmState";
const SWARM_CONFIG_RESOURCE = "SwarmConfig";
const SWARM_GAME_VIEW_PIXELS_PER_SCREEN_UNIT = 4;
const SWARM_CONFIG_PATH = "assets/config.asset.json";
const SWARM_GAMEPLAY_SCENE = "scenes/main.scene.json";
const SHIP_NAME = "ship";
const SHIP_COLLIDER_RADIUS_UNITS = 2;
const SWARM_TITLE_PHASE = "Title";
const SWARM_PLAYING_PHASE = "Playing";
const SWARM_HUD_COMPONENT = "SwarmHud";
const SWARM_HUD_BANNER_FIELD = "bannerBody";
const UI_TEXT_COMPONENT = "UiText";
const UI_TEXT_FIELD = "text";
const TITLE_BANNER_PLAYS = 2;
const EDITED_PATTERN_ROWS = ["#"];
const EDITED_PATTERN_PALETTE = [{char: "#", rgb: "#ff8000"}];
const DEMO_2D_CONFIG_RESOURCE = "Demo2dConfig";
const DEMO_2D_CONFIG_PATH = "assets/config.asset.json";
const DEMO_2D_EDITED_CONFIG_KEY = "pixelsPerSpawn";
const DEMO_2D_EDITED_CONFIG_VALUE = 10;
const DEMO_3D_CONFIG_RESOURCE = "Demo3dConfig";
const DEMO_3D_CONFIG_PATH = "assets/config.asset.json";
const DEMO_3D_EDITED_CONFIG_KEY = "sunRotateStepRad";
const DEMO_3D_EDITED_CONFIG_VALUE = 0.25;
const WEB_PIXELS: GameTarget = {target: "web", backend: "pixels"};
const TERMINAL: GameTarget = {target: "terminal", backend: "cells"};
const EDITOR_VIEWS: readonly EditorView[] = ["scene", "game"];
const BACKEND_INSTALLERS: Readonly<Record<RenderBackendKind, string>> = {cells: "installCellsBackend", pixels: "installPixelsBackend", gpu: "installGpuBackend"};
const UNFOLDED_FEATURE_CONSTANT = "typeof JSENGINE_HAS_";
const UNFOLDED_BLUEPRINT_TRACE = "JSENGINE_BLUEPRINT_TRACE";
const PLAYER_GRAPH = "Demo2dPlayerMovement";
const PLAYER_RIGHT_EVENT = "rightStep";
const PLAYER_RIGHT_MOVE = "moveRight";
const PLAYER_RIGHT_X = "rightX";
const NEXT_TICK = 1;
const FIXTURE_PARENT = join(ROOT, "dist");
const CAMERA_LESS_FIXTURE_PREFIX = "editorWorker-cameraLess-";
const FIXTURE_REMOVAL_RETRIES = 5;
const CAMERA_LESS_PROJECT_NAME = "Camera-less fixture";
const CAMERA_COMPONENT = "Camera";
const MARKER_NAME = "marker";
const MARKER_XYZ = [1, 2, 3];
const ADDED_CAMERA_NAME = "addedCamera";
const MISSING_ONLY: readonly boolean[] = [false];
const MISSING_THEN_ADDED: readonly boolean[] = [false, true];
const MISSING_ADDED_REMOVED: readonly boolean[] = [false, true, false];

interface ViewSize {
    readonly width: number;
    readonly height: number;
}

interface ViewSizes {
    readonly game: ViewSize;
    readonly scene: ViewSize;
}

interface ViewFrames {
    readonly game: number;
    readonly scene: number;
}

interface BuiltProject {
    readonly id: string;
    readonly folder: string;
    readonly bundlePath: string;
    readonly gameTarget: GameTarget;
    readonly files: HttpProjectFileSystem;
    readonly fetch: ServerFetch;
}

const waitUntil = waiterWithin(TIMEOUT_MS, {pollIntervalMs: POLL_INTERVAL_MS});

function sameJson(a: unknown, b: unknown): boolean {
    return JSON.stringify(a) === JSON.stringify(b);
}

function verifySimulatedBundle(bundlePath: string, gameTarget: GameTarget, label: string): void {
    const text = readFileSync(bundlePath, "utf8");
    const installers = Object.entries(BACKEND_INSTALLERS).filter(([, installer]) => text.includes(installer)).map(([backend]) => backend);
    expect(sameJson(installers, [gameTarget.backend]), `${label}: the ${gameTarget.target} ${gameTarget.backend} bundle carries only the ${gameTarget.backend} installer (${installers.join(", ")})`);
    expect(!text.includes(UNFOLDED_FEATURE_CONSTANT), `${label}: the ${gameTarget.target} target's feature constants are folded into the bundle`);
    expect(!text.includes(UNFOLDED_BLUEPRINT_TRACE), `${label}: the blueprint trace constant is folded into the editor bundle`);
}

async function buildProject(server: ProjectServer, path: string, label: string, gameTarget: GameTarget = WEB_PIXELS): Promise<BuiltProject | undefined> {
    const opened = await postJson<OpenProjectResult>(server, "open", {path});
    expect(opened.validation.ok, `${label}: ${path} is a valid project (${JSON.stringify(opened.validation)})`);
    const built = await postJson<BuildProjectResult>(server, `${opened.id}/build`, {gameTarget});
    expect(isBuildSuccess(built) && sameGameTarget(built.gameTarget, gameTarget), `${label}: the project builds on demand for ${gameTarget.target} ${gameTarget.backend} (${JSON.stringify(built)})`);
    const bundlePath = server.bundlePathOf(opened.id);
    if (!isBuildSuccess(built) || bundlePath === undefined) return undefined;
    verifySimulatedBundle(bundlePath, gameTarget, label);
    const fetch = serverFetch(server);
    const files = new HttpProjectFileSystem({projectId: opened.id, rootLabel: path, fetch, events: NO_SERVER_EVENTS});
    return {id: opened.id, folder: opened.path, bundlePath, gameTarget, files, fetch};
}

function noCanvas(): OffscreenCanvas {
    throw new Error("a cells or pixels world draws without a canvas");
}

function extentOf(surface: ProjectWorldSurface): number {
    return surface.kind === "cells" ? surface.columns : surface.widthPx;
}

class EditorWorld {
    public readonly errors: string[] = [];
    public readonly events: EditorEvent[] = [];
    public readonly game: ProjectWorldFrames;
    public readonly scene: ProjectWorldFrames;
    public gameFrames = 0;
    public sceneFrames = 0;
    public readyReports = 0;
    private readonly sounds = new MemoryHostCommandPlayer();
    private readonly hostCommands = new HostCommands();
    private readonly sceneViews: ProjectSceneViews;
    private readonly frameTimer: ReturnType<typeof setInterval>;
    private startedOrNone: ProjectWorldWorker | undefined;
    private disposed = false;

    public constructor(project: BuiltProject, name: string) {
        const backend = project.gameTarget.backend, sizes = VIEW_SIZES[backend];
        this.hostCommands.player = this.sounds;
        this.game = new ProjectWorldFrames(backend);
        this.game.show(sizes.game.width, sizes.game.height);
        this.sceneViews = new ProjectSceneViews(backend, () => name, (level, text) => {
            if (level === "error") this.errors.push(text);
        });
        this.scene = this.sceneViews.open(FIRST_SCENE_VIEW);
        this.scene.show(sizes.scene.width, sizes.scene.height);
        this.sceneViews.frameInfo.onFrameInfo(() => this.sceneFrames++);
        this.frameTimer = setInterval(() => this.runFrame(), EDITOR_FRAME_INTERVAL_MS);
        void this.start(project);
    }

    public get started(): boolean {
        return this.startedOrNone !== undefined;
    }

    public ask<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>> {
        return this.world().request(request);
    }

    public press(key: Key): void {
        this.world().sendInput([{type: "keyDown", key, repeat: false, ...NO_MODIFIERS}, {type: "keyUp", key, ...NO_MODIFIERS}]);
    }

    public soundCommands(opcode: number): readonly PlayedHostCommand[] {
        return this.sounds.played.filter(command => command.opcode === opcode);
    }

    public get soundsClosed(): boolean {
        return this.sounds.played.at(-1)?.opcode === HOST_COMMAND_SCOPE_OPCODES.close;
    }

    public async framesPass(frames: number): Promise<boolean> {
        const target = this.gameFrames + frames;
        return waitUntil(() => this.gameFrames >= target);
    }

    public async framesKeepArriving(): Promise<number> {
        const before = this.gameFrames;
        await sleep(FRAME_ARRIVAL_WINDOW_MS);
        return this.gameFrames - before;
    }

    public async bothViewsKeepDrawing(): Promise<ViewFrames> {
        const game = this.gameFrames, scene = this.sceneFrames;
        await sleep(FRAME_ARRIVAL_WINDOW_MS);
        return {game: this.gameFrames - game, scene: this.sceneFrames - scene};
    }

    public async entityNamed(name: string): Promise<EditorEntitySummary | undefined> {
        return (await this.ask({op: "listEntities"})).entities.find(entity => entity.name === name);
    }

    public async fieldOf(entity: Entity, typeName: string, key: string): Promise<SceneJsonValue | undefined> {
        const details: EditorEntityDetails = await this.ask({op: "getEntity", entity});
        return details.components.find(component => component.typeName === typeName)?.fields[key] as SceneJsonValue | undefined;
    }

    public expectNoErrors(label: string): void {
        expect(this.errors.length === 0, `${label}: no worker errors${this.errors.length > 0 ? ": " + this.errors.join(" | ") : ""}`);
    }

    public dispose(): void {
        this.disposed = true;
        clearInterval(this.frameTimer);
        this.sceneViews.dispose();
        this.game.clear();
        this.startedOrNone?.dispose();
    }

    private async start(project: BuiltProject): Promise<void> {
        try {
            const world = await ProjectWorldWorker.start({
                workerUrl: project.bundlePath,
                files: project.files,
                fetch: project.fetch,
                frames: this.game,
                spawnWorker: url => this.spawn(url),
                createCanvas: noCanvas,
                runMode: PROJECT_WORLD_RUN_MODE,
                openHostCommandScope: () => this.hostCommands.openScope(),
                onFrame: (_world, frame) => this.gameFrameArrived(frame),
                onFailed: (_world, text) => this.errors.push(text),
            });
            if (this.disposed) {
                world.dispose();
                return;
            }
            this.startedOrNone = world;
            world.events.onEvent(event => this.events.push(event));
            this.sceneViews.attach(world.sceneViewPort);
        } catch (error) {
            this.errors.push(errorText(error));
        }
    }

    private spawn(url: string): ProjectWorker {
        const worker = new Worker(url, MODULE_WORKER) as unknown as ProjectWorker;
        worker.addEventListener("message", event => {
            if (worldMessageFieldsOf(event.data).type === READY_MESSAGE_TYPE) this.readyReports++;
        });
        return worker;
    }

    private world(): ProjectWorldWorker {
        if (this.startedOrNone === undefined) throw new Error([NOT_STARTED_TEXT, ...this.errors].join(": "));
        return this.startedOrNone;
    }

    private gameFrameArrived(frame: ProjectWorldFrame): void {
        this.gameFrames++;
        this.game.receive(frame);
    }

    private runFrame(): void {
        this.game.frameShown();
        this.scene.frameShown();
        this.startedOrNone?.trigger();
    }
}

function gameCameraReports(events: readonly EditorEvent[]): boolean[] {
    return events.filter((event): event is EditorGameCameraChangedEvent => event.kind === "gameCameraChanged").map(event => event.present);
}

function drawsBoth(frames: ViewFrames): boolean {
    return frames.game > 0 && frames.scene > 0;
}

function framesText(frames: ViewFrames): string {
    return `${frames.game} game and ${frames.scene} scene frames in ${FRAME_ARRIVAL_WINDOW_MS} ms`;
}

async function verifyStartsInEditMode(editor: EditorWorld, label: string): Promise<void> {
    expect(await waitUntil(() => editor.started), `${label}: the worker reports ready`);
    expect(await waitUntil(() => editor.gameFrames > 0 && editor.sceneFrames > 0), `${label}: game and scene view frames arrive in edit mode`);
    const state = await editor.ask({op: "setMode", mode: "edit"});
    expect(state.mode === "edit" && state.gameplayTicks === 0, `${label}: the world starts in edit mode with no gameplay ticks (${JSON.stringify(state)})`);
    const arrived = await editor.bothViewsKeepDrawing();
    expect(drawsBoth(arrived), `${label}: edit mode keeps presenting both views (${framesText(arrived)})`);
    const cameraReports = gameCameraReports(editor.events);
    expect(cameraReports.length === 0, `${label}: no missing game camera is reported while the start scene's camera loads (${JSON.stringify(cameraReports)})`);
    expect(editor.readyReports === 1, `${label}: ready is reported once while frames keep arriving (${editor.readyReports})`);
    const [scene, game] = await Promise.all([editor.ask({op: "getViewInfo", view: "scene"}), editor.ask({op: "getViewInfo", view: "game"})]);
    expect(scene.screenWidth > 0 && scene.screenWidth * extentOf(editor.game.surface) === game.screenWidth * extentOf(editor.scene.surface),
        `${label}: each view's info is in its own screen units (scene ${scene.screenWidth}, game ${game.screenWidth} wide)`);
}

async function verifySchemas(editor: EditorWorld, label: string, typeNames: readonly string[]): Promise<void> {
    const {components} = await editor.ask({op: "describeSchemas"});
    const localPosition = components.find(component => component.typeName === "LocalPosition");
    expect(sameJson(localPosition?.fields, [{key: "xyz", kind: "vec3"}]), `${label}: describeSchemas includes LocalPosition with its vec3 field`);
    const missing = typeNames.filter(typeName => !components.some(component => component.typeName === typeName));
    expect(missing.length === 0, `${label}: describeSchemas includes ${typeNames.join(", ")}${missing.length > 0 ? ` (missing ${missing.join(", ")})` : ""}`);
}

async function verifyResourceSchemas(editor: EditorWorld, label: string, typeNames: readonly string[]): Promise<void> {
    const {resources} = await editor.ask({op: "describeSchemas"});
    for (const typeName of typeNames) {
        expect(resources.some(resource => resource.typeName === typeName), `${label}: describeSchemas lists the ${typeName} resource`);
    }
}

async function verifySaveLoad(editor: EditorWorld, label: string, checkedName: string): Promise<void> {
    const before = (await editor.ask({op: "listEntities"})).entities;
    const saved = await editor.ask({op: "saveScene"});
    const checked = before.find(entity => entity.name === checkedName);
    const checkedXyz = checked === undefined ? undefined : await editor.fieldOf(checked.entity, "LocalPosition", "xyz");
    const loaded = await editor.ask({op: "loadScene", sceneText: saved.sceneText, path: SAVED_SCENE_PATH});
    const after = (await editor.ask({op: "listEntities"})).entities;
    expect(loaded.entityCount === before.length && after.length === before.length,
        `${label}: saveScene -> loadScene keeps the entity count (${before.length} -> ${loaded.entityCount} loaded, ${after.length} listed)`);
    expect(after.every(entity => !before.some(old => old.entity === entity.entity)), `${label}: loadScene replaced every entity`);
    const reloaded = after.find(entity => entity.name === checkedName);
    const reloadedXyz = reloaded === undefined ? undefined : await editor.fieldOf(reloaded.entity, "LocalPosition", "xyz");
    expect(checkedXyz !== undefined && sameJson(reloadedXyz, checkedXyz), `${label}: ${checkedName} kept its position through save and load (${JSON.stringify(reloadedXyz)})`);
    const resaved = await editor.ask({op: "saveScene"});
    expect(resaved.sceneText === saved.sceneText, `${label}: saving the loaded scene gives the same scene text`);
    expect(!resaved.sceneText.includes(SCENE_INSTANCE_COMPONENT_NAME), `${label}: the saved scene text carries no scene membership`);
    const arrived = await editor.framesKeepArriving();
    expect(arrived > 0, `${label}: frames still arrive after loading (${arrived} in ${FRAME_ARRIVAL_WINDOW_MS} ms)`);
}

function boundsCentre(bounds: {readonly min: readonly number[], readonly max: readonly number[]}): number[] {
    const centre: number[] = [];
    for (let axis = 0; axis < AXES; axis++) centre.push((bounds.min[axis] + bounds.max[axis]) * HALF);
    return centre;
}

function toScreen(matrix: readonly number[], point: readonly number[]): {x: number, y: number} {
    const [x, y, z] = point;
    const w = matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15];
    return {
        x: (matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12]) / w,
        y: (matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13]) / w,
    };
}

async function verifyPickingNamed(editor: EditorWorld, label: string, name: string, view: EditorView): Promise<void> {
    const target = await editor.entityNamed(name);
    if (target === undefined) expect(false, `${label}: ${name} exists to be picked`);
    else await verifyPicking(editor, label, target.entity, name, view);
}

async function verifyPicking(editor: EditorWorld, label: string, entity: Entity, name: string, view: EditorView): Promise<void> {
    const info = await editor.ask({op: "getViewInfo", view, entities: [entity]});
    const point = toScreen(info.worldToScreen, boundsCentre(info.bounds[0]));
    const picked = await editor.ask({op: "pickEntities", x: point.x, y: point.y, view});
    expect(picked.entities.includes(entity),
        `${label}: picking the ${view} view at the projected centre of ${name} (${point.x.toFixed(2)}, ${point.y.toFixed(2)}, ${info.projection}) finds it (${JSON.stringify(picked.entities)})`);
}

async function verifyColliderGizmo(editor: EditorWorld, label: string, entity: Entity, name: string): Promise<void> {
    const info = await editor.ask({op: "getViewInfo", view: "scene", entities: [entity]});
    const [shape] = info.colliders;
    expect(info.colliders.length === 1 && shape.kind === "sphere" && shape.entity === entity && shape.radius === SHIP_COLLIDER_RADIUS_UNITS && !shape.trigger,
        `${label}: the Scene view info carries the sphere collider of ${name} (${JSON.stringify(info.colliders)})`);
}

async function verifyEntitySystems(editor: EditorWorld, label: string, entity: Entity, name: string): Promise<void> {
    const {systems} = await editor.ask({op: "getEntitySystems", entity});
    const localToWorld = systems.find(system => system.name === "LocalToWorldSystem");
    const access = Object.fromEntries(localToWorld?.components.map(component => [component.typeName, component.access]) ?? []);
    expect(localToWorld !== undefined && localToWorld.running && localToWorld.groupPath.includes("TranslationSystemGroup")
        && access.LocalPosition === "read" && access.LocalToWorld === "write",
        `${label}: getEntitySystems shows LocalToWorldSystem reading LocalPosition and writing LocalToWorld of ${name} (${JSON.stringify(localToWorld)})`);
}

async function verifyMoving(editor: EditorWorld, label: string, name: string): Promise<void> {
    const target = await editor.entityNamed(name);
    if (target === undefined) return;
    await editor.framesPass(BOUNDS_SETTLE_FRAMES);
    const before = (await editor.ask({op: "getViewInfo", view: "scene", entities: [target.entity]})).bounds[0];
    const previous = await editor.fieldOf(target.entity, "LocalPosition", "xyz") as number[];
    const moved = await editor.ask({op: "setFields", edits: [{entity: target.entity, typeName: "LocalPosition", key: "xyz", value: MOVED_PLAYER_XYZ}]});
    expect(sameJson(moved.values, [MOVED_PLAYER_XYZ]), `${label}: setFields moves ${name} (${JSON.stringify(moved.values)})`);
    await editor.framesPass(BOUNDS_SETTLE_FRAMES);
    const after = (await editor.ask({op: "getViewInfo", view: "scene", entities: [target.entity]})).bounds[0];
    const shift = after.min[X_COMPONENT] - before.min[X_COMPONENT];
    expect(shift === MOVED_PLAYER_XYZ[X_COMPONENT] - previous[X_COMPONENT], `${label}: the bounds of ${name} followed the move (x shift ${shift})`);
    await verifyPicking(editor, label, target.entity, name, "scene");
}

async function verifyUndoOfDestroy(editor: EditorWorld, label: string, name: string): Promise<void> {
    const target = await editor.entityNamed(name);
    if (target === undefined) return;
    const xyz = await editor.fieldOf(target.entity, "LocalPosition", "xyz");
    const {documentText} = await editor.ask({op: "serializeEntities", entities: [target.entity]});
    await editor.ask({op: "destroyEntity", entity: target.entity});
    expect(await editor.entityNamed(name) === undefined, `${label}: ${name} is gone after destroyEntity`);
    const restored = await editor.ask({op: "instantiateEntities", documentText, parent: target.parent, siblingIndex: target.siblingIndex});
    const again = await editor.entityNamed(name);
    expect(again !== undefined && again.entity === restored.roots[0] && again.parent === target.parent && again.siblingIndex === target.siblingIndex,
        `${label}: instantiateEntities restores ${name} under the same parent at sibling ${target.siblingIndex}`);
    const restoredXyz = again === undefined ? undefined : await editor.fieldOf(again.entity, "LocalPosition", "xyz");
    expect(sameJson(restoredXyz, xyz), `${label}: the restored ${name} kept its position (${JSON.stringify(restoredXyz)})`);
}

async function verifyPrefabs(editor: EditorWorld, label: string, name: string): Promise<void> {
    const source = await editor.entityNamed(name);
    if (source === undefined) return;
    const {documentText} = await editor.ask({op: "serializeEntities", entities: [source.entity]});
    const created = await editor.ask({op: "instantiateEntities", documentText, prefabSourcePath: PREFAB_PATH});
    const instance = created.roots[0];
    const fresh = await editor.ask({op: "getPrefabOverrides", entity: instance});
    expect(fresh.sourcePath === PREFAB_PATH && fresh.overrides.length === 0, `${label}: a new prefab instance has no overrides (${JSON.stringify(fresh)})`);
    await editor.ask({op: "setField", entity: instance, typeName: "Sprite", key: "tint", value: OVERRIDDEN_TINT});
    const overridden = await editor.ask({op: "getPrefabOverrides", entity: instance});
    expect(sameJson(overridden.overrides, ["/Sprite.tint"]), `${label}: editing the tint of the instance is an override (${JSON.stringify(overridden.overrides)})`);
    const document = parseSceneDocument(documentText);
    document.entities[0].components.Sprite.opacity = UPDATED_OPACITY;
    const {updated} = await editor.ask({op: "updatePrefabInstances", sourcePath: PREFAB_PATH, documentText: JSON.stringify(document)});
    const opacity = await editor.fieldOf(instance, "Sprite", "opacity");
    const tint = await editor.fieldOf(instance, "Sprite", "tint");
    expect(updated.includes(instance) && opacity === UPDATED_OPACITY && tint === OVERRIDDEN_TINT,
        `${label}: updating the prefab changes the opacity of the instance (${opacity}) and keeps its overridden tint (${tint})`);
    await editor.ask({op: "destroyEntity", entity: instance});
}

function savedNames(sceneText: string): (string | null)[] {
    return parseSceneDocument(sceneText).entities.map(record => record.name);
}

async function verifyAdditiveScenes(editor: EditorWorld, label: string): Promise<void> {
    const before = await editor.ask({op: "listEntities"});
    const opened = before.activeSceneId;
    expect(opened !== NO_SCENE && before.scenes.length === 1, `${label}: one scene is open and active before adding one (${JSON.stringify(before.scenes)}, active ${opened})`);
    const added = await editor.ask({op: "loadScene", sceneText: ADDED_SCENE_TEXT, path: ADDED_SCENE_PATH, additive: true});
    const withAdded = await editor.ask({op: "listEntities"});
    const addedRoot = withAdded.entities.find(entity => entity.name === ADDED_ROOT_NAME);
    expect(withAdded.entities.length === before.entities.length + 1 && withAdded.scenes.length === 2 && withAdded.activeSceneId === opened,
        `${label}: an additive load keeps the open scene active and adds its entities beside it (${before.entities.length} -> ${withAdded.entities.length})`);
    expect(addedRoot?.sceneId === added.sceneId && withAdded.entities.every(entity => entity === addedRoot || entity.sceneId === opened),
        `${label}: every listed entity reports the scene it belongs to`);

    const activated = await editor.ask({op: "setActiveScene", scene: {id: added.sceneId, path: ADDED_SCENE_PATH}});
    const made = await editor.ask({op: "createEntity", name: MADE_IN_ADDED_NAME});
    const afterCreate = await editor.ask({op: "listEntities"});
    expect(activated.sceneId === added.sceneId && afterCreate.activeSceneId === added.sceneId
        && afterCreate.entities.find(entity => entity.entity === made.entity)?.sceneId === added.sceneId,
    `${label}: after Set Active, a new entity lands in the added scene`);
    expect(sameJson(afterCreate.editedSceneIds, [added.sceneId]), `${label}: only the added scene is marked edited (${JSON.stringify(afterCreate.editedSceneIds)})`);

    const savedAdded = await editor.ask({op: "saveScene", scene: {id: added.sceneId, path: ADDED_SCENE_PATH}});
    const savedOpened = await editor.ask({op: "saveScene", scene: {id: opened, path: before.scenes[0].path}});
    expect(sameJson(savedNames(savedAdded.sceneText), [ADDED_ROOT_NAME, MADE_IN_ADDED_NAME]), `${label}: saving the added scene writes only its entities (${JSON.stringify(savedNames(savedAdded.sceneText))})`);
    expect(savedNames(savedOpened.sceneText).length === before.entities.length && !savedOpened.sceneText.includes(ADDED_ROOT_NAME),
        `${label}: saving the open scene leaves the added scene's entities out`);
    expect((await editor.ask({op: "listEntities"})).editedSceneIds.length === 0, `${label}: saving clears the edited marks`);

    const unloaded = await editor.ask({op: "unloadScene", sceneId: added.sceneId});
    const afterUnload = await editor.ask({op: "listEntities"});
    expect(unloaded.activeSceneId === opened && afterUnload.entities.length === before.entities.length && afterUnload.scenes.length === 1,
        `${label}: unloading the added scene removes exactly its entities and makes the open scene active again`);
}

async function verifyPrefabTab(editor: EditorWorld, project: BuiltProject, label: string): Promise<void> {
    const before = await editor.ask({op: "listEntities"});
    const stash = await editor.ask({op: "exportSnapshot"});
    const prefabText = await project.files.readText(DEMO_2D_PREFAB_PATH);
    const opened = await editor.ask({op: "loadScene", sceneText: prefabText, path: DEMO_2D_PREFAB_PATH});
    const prefabListing = await editor.ask({op: "listEntities"});
    const root = prefabListing.entities.find(entity => entity.name === PREFAB_TAB_ROOT_NAME);
    expect(root !== undefined && prefabListing.entities.every(entity => entity.sceneId === opened.sceneId) && prefabListing.activeSceneId === opened.sceneId,
        `${label}: the prefab opens on its own as the only scene (${prefabListing.entities.length} entities)`);
    if (root === undefined) return;
    await editor.ask({op: "setField", entity: root.entity, typeName: "LocalPosition", key: "xyz", value: PREFAB_TAB_EDITED_XYZ});
    expect(sameJson((await editor.ask({op: "listEntities"})).editedSceneIds, [opened.sceneId]), `${label}: editing the prefab marks the prefab tab's scene`);
    const savedPrefab = await editor.ask({op: "saveScene", scene: {id: opened.sceneId, path: DEMO_2D_PREFAB_PATH}});
    expect(sameJson(savedNames(savedPrefab.sceneText), savedNames(prefabText)), `${label}: saving the prefab tab writes the prefab's entities only`);

    const restored = await editor.ask({op: "importSnapshot", documentText: stash.documentText, mode: "edit", recordIds: recordIdsOfRecords(stash.records)});
    const back = await editor.ask({op: "listEntities"});
    const remap = entityRemapOf(stash, restored);
    expect(restored.entities.length === stash.entities.length && back.entities.length === before.entities.length && back.activeSceneId === before.activeSceneId,
        `${label}: going back from the prefab tab restores the scene, its entities and its active scene`);
    expect(before.entities.every(entity => back.entities.some(listed => listed.entity === remap.get(entity.entity) && listed.name === entity.name && listed.sceneId === entity.sceneId)),
        `${label}: every entity comes back with its name and scene, remapped by record`);
    const {updated} = await editor.ask({op: "updatePrefabInstances", sourcePath: DEMO_2D_PREFAB_PATH, documentText: savedPrefab.sceneText});
    expect(Array.isArray(updated), `${label}: the restored scene takes the saved prefab (${updated.length} instances updated)`);
    expect(back.editedSceneIds.length === 0, `${label}: restoring a stashed tab starts with no edited marks`);
}

async function verifyDomainReload(project: BuiltProject, editor: EditorWorld, label: string, checkedName: string): Promise<void> {
    const checked = await editor.entityNamed(checkedName);
    const checkedXyz = checked === undefined ? undefined : await editor.fieldOf(checked.entity, "LocalPosition", "xyz");
    const exported = await editor.ask({op: "exportSnapshot"});
    const reloaded = new EditorWorld(project, `${label} (reloaded)`);
    try {
        expect(await waitUntil(() => reloaded.started), `${label}: a second worker from the same bundle reports ready`);
        const imported = await reloaded.ask(importSnapshotRequest(exported));
        const remap = entityRemapOf(exported, imported);
        expect(imported.entities.length === exported.entities.length, `${label}: importSnapshot recreates every exported entity (${exported.entities.length} -> ${imported.entities.length})`);
        expect(exported.records.every(record => record !== null) && sameJson(imported.records, exported.records), `${label}: every entity keeps its scene record id through the domain reload`);
        expect(imported.report.skippedComponentTypes.length === 0, `${label}: every component type survives the domain reload (${JSON.stringify(imported.report.skippedComponentTypes)})`);
        const moved = checked === undefined ? undefined : remap.get(checked.entity);
        const movedXyz = moved === undefined ? undefined : await reloaded.fieldOf(moved, "LocalPosition", "xyz");
        expect(checkedXyz !== undefined && sameJson(movedXyz, checkedXyz), `${label}: the remapped ${checkedName} kept its position through the domain reload (${JSON.stringify(movedXyz)})`);
        expect(await waitUntil(() => reloaded.gameFrames > 0 && reloaded.sceneFrames > 0), `${label}: the second worker presents game and scene view frames`);
        expect(reloaded.readyReports === 1, `${label}: the second worker reported ready once (${reloaded.readyReports})`);
        reloaded.expectNoErrors(`${label} (reloaded)`);
    } finally {
        reloaded.dispose();
    }
}

function playerTraces(editor: EditorWorld): EditorBlueprintTraceEvent[] {
    return editor.events.filter((event): event is EditorBlueprintTraceEvent => event.kind === "blueprintTrace" && event.graph === PLAYER_GRAPH);
}

async function verifyBlueprintDebugging(editor: EditorWorld, label: string, player: Entity): Promise<void> {
    const watched = await editor.ask({op: "setBlueprintDebug", graph: PLAYER_GRAPH, entity: player, breakpoints: [PLAYER_RIGHT_MOVE]});
    expect(sameJson(watched.graphs, [PLAYER_GRAPH]), `${label}: setBlueprintDebug watches ${PLAYER_GRAPH} (${JSON.stringify(watched)})`);
    const eventsBefore = editor.events.length;
    await editor.ask({op: "setMode", mode: "play"});
    editor.press(Key.Right);
    const hitTrace = () => playerTraces(editor).find(trace => trace.hitBreakpoint === PLAYER_RIGHT_MOVE);
    expect(await waitUntil(() => hitTrace() !== undefined), `${label}: a breakpoint on ${PLAYER_RIGHT_MOVE} is reported in a blueprintTrace event once Right moves the player`);
    const hit = hitTrace();
    if (hit === undefined) return;
    const ran = hit.nodes.find(node => node.id === PLAYER_RIGHT_EVENT)?.runs;
    const rightX = hit.nodes.find(node => node.id === PLAYER_RIGHT_X)?.values.result;
    expect(hit.entity === player && ran === 1 && rightX === PLAYER_MOVED_X, `${label}: the trace names the player, the key event that ran and the x it moved to (${JSON.stringify(hit)})`);
    const pausedAfterHit = () => editor.events.slice(eventsBefore).some(event => event.kind === "modeChanged" && event.mode === "paused");
    expect(await waitUntil(pausedAfterHit), `${label}: the breakpoint pauses play after its tick`);
    await editor.ask({op: "step"});
    const steppedTrace = () => playerTraces(editor).find(trace => trace.tick === hit.tick + NEXT_TICK);
    expect(await waitUntil(() => steppedTrace() !== undefined), `${label}: Step runs one more tick and its trace arrives`);
    expect(steppedTrace()?.hitBreakpoint === undefined, `${label}: a stepped tick does not break (${JSON.stringify(steppedTrace())})`);
    await editor.ask({op: "setMode", mode: "edit"});
    const cleared = await editor.ask({op: "clearBlueprintDebug", graph: PLAYER_GRAPH});
    expect(cleared.graphs.length === 0, `${label}: clearBlueprintDebug stops watching ${PLAYER_GRAPH}`);
}

async function verify2d(project: BuiltProject): Promise<void> {
    const label = "2D editor";
    const editor = new EditorWorld(project, "the 2D editor");
    try {
        await verifyStartsInEditMode(editor, label);
        await verifySchemas(editor, label, ["Sprite", "UiText", "UiImage", "TweenSpriteTint", "Player"]);
        await verifyResourceSchemas(editor, label, [PIXEL_RENDER_SETTINGS_RESOURCE, SPRITE_PIXEL_PASS_SETTINGS_RESOURCE, CELL_RENDER_SETTINGS_RESOURCE]);

        const camera = await editor.entityNamed(CAMERA_NAME);
        const player = await editor.entityNamed(PLAYER_NAME);
        expect(camera !== undefined, `${label}: listEntities has ${CAMERA_NAME}`);
        expect(player !== undefined && player.parent === camera?.entity, `${label}: listEntities has the player ${PLAYER_NAME}, parented to the camera`);
        if (player === undefined) return;

        const set = await editor.ask({op: "setField", entity: player.entity, typeName: "LocalPosition", key: "xyz", value: PLAYER_EDITED_XYZ});
        const shown = await editor.fieldOf(player.entity, "LocalPosition", "xyz");
        expect(sameJson(set.value, PLAYER_EDITED_XYZ) && sameJson(shown, PLAYER_EDITED_XYZ), `${label}: setField then getEntity shows the new position (${JSON.stringify(shown)})`);

        editor.press(Key.Right);
        expect(await editor.framesPass(EDIT_FRAMES_AFTER_KEY), `${label}: ${EDIT_FRAMES_AFTER_KEY} edit frames passed after pressing Right`);
        const editX = (await editor.fieldOf(player.entity, "LocalPosition", "xyz") as number[])[X_COMPONENT];
        expect(editX === PLAYER_EDITED_XYZ[X_COMPONENT], `${label}: an arrow key does not move the player in edit mode (x ${editX})`);
        await verifyEntitySystems(editor, label, player.entity, PLAYER_NAME);

        const playing = await editor.ask({op: "setMode", mode: "play"});
        expect(playing.mode === "play", `${label}: setMode play`);
        editor.press(Key.Right);
        const moved = await waitUntil(async () => (await editor.fieldOf(player.entity, "LocalPosition", "xyz") as number[])[X_COMPONENT] === PLAYER_MOVED_X);
        expect(moved, `${label}: the same arrow key moves the player in play mode (x ${PLAYER_EDITED_XYZ[X_COMPONENT]} -> ${PLAYER_MOVED_X})`);

        const paused = await editor.ask({op: "setMode", mode: "paused"});
        const stepped = await editor.ask({op: "step"});
        expect(paused.mode === "paused" && stepped.mode === "paused" && stepped.gameplayTicks === paused.gameplayTicks + 1,
            `${label}: step runs one gameplay tick (${paused.gameplayTicks} -> ${stepped.gameplayTicks})`);

        const stopped = await editor.ask({op: "setMode", mode: "edit"});
        const restored = await editor.fieldOf(player.entity, "LocalPosition", "xyz");
        expect(stopped.mode === "edit" && sameJson(restored, PLAYER_EDITED_XYZ), `${label}: stop restores the snapshot position (${JSON.stringify(restored)})`);
        await verifyBlueprintDebugging(editor, label, player.entity);

        const parent = await editor.ask({op: "createEntity", name: "editorParent"});
        const child = await editor.ask({op: "createEntity", name: "editorChild", parent: parent.entity});
        const listedChild = await editor.entityNamed("editorChild");
        expect(await editor.entityNamed("editorParent") !== undefined && listedChild?.parent === parent.entity, `${label}: created entities are listed, the child under its parent`);
        const {destroyed} = await editor.ask({op: "destroyEntity", entity: parent.entity});
        const remaining = (await editor.ask({op: "listEntities"})).entities.filter(entity => entity.name === "editorParent" || entity.name === "editorChild");
        expect(destroyed.includes(child.entity) && remaining.length === 0, `${label}: destroying the parent removed its child`);

        expect(editor.events.some(event => event.kind === "modeChanged" && event.mode === "play"), `${label}: the editor receives a modeChanged event for play`);
        await verifyPickingNamed(editor, label, PLAYER_NAME, "scene");
        await verifyMoving(editor, label, PLAYER_NAME);
        await verifyUndoOfDestroy(editor, label, PLAYER_NAME);
        await verifyPrefabs(editor, label, PLAYER_NAME);
        await verifySaveLoad(editor, label, PLAYER_NAME);
        await verifyAdditiveScenes(editor, label);
        await verifyPrefabTab(editor, project, label);
        await verifyConfigEdit(editor, label, DEMO_2D_CONFIG_RESOURCE, DEMO_2D_CONFIG_PATH, DEMO_2D_EDITED_CONFIG_KEY, DEMO_2D_EDITED_CONFIG_VALUE);
        const cross = await editor.entityNamed(PLAYER_NAME);
        if (cross !== undefined) await verifySpritePatternEdit(editor, label, cross.entity, PLAYER_NAME);
        await verifyDomainReload(project, editor, label, PLAYER_NAME);
        await verifyUneditedSaves(editor, project, label);
        editor.expectNoErrors(label);
    } catch (error) {
        expect(false, `${label}: ${errorText(error)}`);
    } finally {
        editor.dispose();
    }
}

async function verify3d(project: BuiltProject): Promise<void> {
    const label = "3D editor";
    const editor = new EditorWorld(project, "the 3D editor");
    try {
        await verifyStartsInEditMode(editor, label);
        await verifySchemas(editor, label, ["RenderMesh", "DirectionalLight"]);
        await verifyResourceSchemas(editor, label, [MESH_PIXEL_PASS_SETTINGS_RESOURCE]);
        const meshSettings = await editor.ask({op: "getResource", typeName: MESH_RENDER_SETTINGS_RESOURCE});
        expect(meshSettings.dataAssetPath === MESH_RENDER_SETTINGS_PATH,
            `${label}: ${MESH_RENDER_SETTINGS_RESOURCE} is loaded from ${MESH_RENDER_SETTINGS_PATH} (${meshSettings.dataAssetPath})`);

        const camera = await editor.entityNamed(CAMERA_NAME);
        expect(camera !== undefined, `${label}: listEntities has ${CAMERA_NAME}`);
        const meshes = (await editor.ask({op: "listEntities"})).entities.filter(entity => entity.componentTypeNames.includes("RenderMesh"));
        expect(meshes.length > 0, `${label}: the spawned model is listed with a RenderMesh`);
        if (camera === undefined) return;

        await editor.ask({op: "setField", entity: camera.entity, typeName: "LocalPosition", key: "xyz", value: CAMERA_EDITED_XYZ});
        const shown = await editor.fieldOf(camera.entity, "LocalPosition", "xyz");
        expect(sameJson(shown, CAMERA_EDITED_XYZ), `${label}: setField then getEntity shows the new camera position (${JSON.stringify(shown)})`);

        const paused = await editor.ask({op: "setMode", mode: "paused"});
        const stepped = await editor.ask({op: "step"});
        expect(stepped.gameplayTicks === paused.gameplayTicks + 1, `${label}: step runs one gameplay tick (${paused.gameplayTicks} -> ${stepped.gameplayTicks})`);
        await editor.ask({op: "setField", entity: camera.entity, typeName: "LocalPosition", key: "xyz", value: CAMERA_PAUSED_XYZ});
        await editor.ask({op: "setMode", mode: "edit"});
        const restored = await editor.fieldOf(camera.entity, "LocalPosition", "xyz");
        expect(sameJson(restored, CAMERA_EDITED_XYZ), `${label}: stop restores the snapshot camera position (${JSON.stringify(restored)})`);

        if (meshes.length > 0) await verifyPicking(editor, label, meshes[0].entity, "the spawned model", "scene");
        await verifySaveLoad(editor, label, CAMERA_NAME);
        const reloadedMeshes = (await editor.ask({op: "listEntities"})).entities.filter(entity => entity.componentTypeNames.includes("RenderMesh"));
        const meshPath = reloadedMeshes.length === 0 ? undefined : await editor.fieldOf(reloadedMeshes[0].entity, "RenderMesh", "mesh");
        expect(reloadedMeshes.length === meshes.length && typeof (meshPath as {path?: unknown} | undefined)?.path === "string",
            `${label}: the loaded scene has its meshes back by path (${JSON.stringify(meshPath)})`);
        await verifyConfigEdit(editor, label, DEMO_3D_CONFIG_RESOURCE, DEMO_3D_CONFIG_PATH, DEMO_3D_EDITED_CONFIG_KEY, DEMO_3D_EDITED_CONFIG_VALUE);
        await verifyDomainReload(project, editor, label, CAMERA_NAME);
        await verifyUneditedSaves(editor, project, label);
        editor.expectNoErrors(label);
    } catch (error) {
        expect(false, `${label}: ${errorText(error)}`);
    } finally {
        editor.dispose();
    }
}

function isSceneOrPrefabFile(entry: ProjectEntry): boolean {
    return entry.kind === "file" && (entry.path.endsWith(SCENE_EXTENSION) || entry.path.endsWith(PREFAB_EXTENSION));
}

function recordLinks(sceneText: string): string {
    return JSON.stringify(parseSceneDocument(sceneText).entities.map(record => [record.id, record.name, record.components.Parent?.entity ?? null]));
}

async function savedUnedited(editor: EditorWorld, sceneText: string, path: string): Promise<string> {
    const loaded = await editor.ask({op: "loadScene", sceneText, path});
    return (await editor.ask({op: "saveScene", scene: {id: loaded.sceneId, path}})).sceneText;
}

async function verifyUneditedSaves(editor: EditorWorld, project: BuiltProject, label: string): Promise<void> {
    const paths = (await project.files.list()).filter(isSceneOrPrefabFile).map(entry => entry.path).sort();
    const renumbered: string[] = [];
    const unstable: string[] = [];
    for (const path of paths) {
        const fileText = await project.files.readText(path);
        const saved = await savedUnedited(editor, fileText, path);
        if (recordLinks(saved) !== recordLinks(fileText)) renumbered.push(path);
        if (await savedUnedited(editor, saved, path) !== saved) unstable.push(path);
    }
    expect(paths.length > 0 && renumbered.length === 0,
        `${label}: every scene and prefab file (${paths.length}) saves unedited with the ids and parent links it was loaded with${renumbered.length > 0 ? ` (renumbered: ${renumbered.join(", ")})` : ""}`);
    expect(unstable.length === 0, `${label}: saving each saved file again unedited gives the same text${unstable.length > 0 ? ` (changed: ${unstable.join(", ")})` : ""}`);
}

async function openStartScene(editor: EditorWorld, project: BuiltProject, label: string, path: string): Promise<void> {
    const sceneText = await project.files.readText(path);
    const loaded = await editor.ask({op: "loadScene", sceneText, path});
    expect(loaded.entityCount > 0, `${label}: the start scene ${path} opens (${loaded.entityCount} entities)`);
}

async function verifySpritePatternEdit(editor: EditorWorld, label: string, entity: Entity, name: string): Promise<void> {
    const before = await editor.fieldOf(entity, "Sprite", "image") as {rows?: unknown, palette?: unknown} | undefined;
    expect(Array.isArray(before?.rows) && Array.isArray(before?.palette), `${label}: the sprite image of ${name} is an inline pattern (${JSON.stringify(before)})`);
    const edited = {rows: EDITED_PATTERN_ROWS, palette: EDITED_PATTERN_PALETTE};
    await editor.ask({op: "setField", entity, typeName: "Sprite", key: "image", value: edited});
    const image = await editor.fieldOf(entity, "Sprite", "image");
    expect(sameJson(image, edited), `${label}: the inline sprite pattern of ${name} is editable (${JSON.stringify(image)})`);
    expect(await editor.framesPass(BOUNDS_SETTLE_FRAMES), `${label}: frames pass after editing the sprite pattern`);
    const saved = parseSceneDocument((await editor.ask({op: "saveScene"})).sceneText);
    const savedImage = saved.entities.find(record => record.name === name)?.components.Sprite?.image;
    expect(sameJson(savedImage ?? null, edited), `${label}: the edited pattern is the saved form of the sprite image (${JSON.stringify(savedImage)})`);
}

async function verifyConfigEdit(editor: EditorWorld, label: string, typeName: string, path: string, key: string, value: SceneJsonValue): Promise<void> {
    const loaded = await editor.ask({op: "getResource", typeName});
    expect(loaded.dataAssetPath === path, `${label}: ${typeName} is loaded from ${path} (${loaded.dataAssetPath})`);
    await editor.ask({op: "setMode", mode: "paused"});
    await editor.ask({op: "setResourceField", typeName, key, value});
    const edited = await editor.ask({op: "getResource", typeName});
    expect(sameJson(edited.fields[key], value), `${label}: ${typeName}.${key} is editable while paused (${JSON.stringify(edited.fields[key])})`);
    const {reloaded} = await editor.ask({op: "reloadDataAsset", path});
    const restored = await editor.ask({op: "getResource", typeName});
    expect(reloaded && sameJson(restored.fields[key], loaded.fields[key]), `${label}: reloading ${path} restores ${typeName}.${key} from the file (${JSON.stringify(restored.fields[key])})`);
    await editor.ask({op: "setMode", mode: "edit"});
}

async function swarmPhase(editor: EditorWorld): Promise<unknown> {
    return (await editor.ask({op: "getResource", typeName: SWARM_STATE_RESOURCE})).fields.phase;
}

async function pixelsPerScreenUnitIn(editor: EditorWorld): Promise<unknown> {
    const listed = await editor.ask({op: "listSettings"});
    if (!listed.resources.some(resource => resource.typeName === PIXEL_RENDER_SETTINGS_RESOURCE)) return undefined;
    return (await editor.ask({op: "getResource", typeName: PIXEL_RENDER_SETTINGS_RESOURCE})).fields.pixelsPerScreenUnitX;
}

async function verifySwarmGate(editor: EditorWorld, label: string): Promise<void> {
    editor.press(Key.Enter);
    expect(await editor.framesPass(EDIT_FRAMES_AFTER_KEY), `${label}: ${EDIT_FRAMES_AFTER_KEY} edit frames passed after pressing Enter`);
    const editPhase = await swarmPhase(editor);
    expect(editPhase === SWARM_TITLE_PHASE, `${label}: Enter does not start a game in edit mode, the generated system list is suspended (phase ${JSON.stringify(editPhase)})`);
    const opened = await editor.ask({op: "listEntities"});
    const editUnit = await pixelsPerScreenUnitIn(editor);
    await editor.ask({op: "setMode", mode: "play"});
    editor.press(Key.Enter);
    const started = await waitUntil(async () => await swarmPhase(editor) === SWARM_PLAYING_PHASE);
    expect(started, `${label}: the same Enter starts a game in play mode`);
    const playing = await editor.ask({op: "listEntities"});
    expect(playing.activeSceneId !== opened.activeSceneId && playing.scenes.some(scene => scene.id === playing.activeSceneId && scene.path === SWARM_GAMEPLAY_SCENE),
        `${label}: starting the game loads ${SWARM_GAMEPLAY_SCENE} as a new active scene (${opened.activeSceneId} -> ${playing.activeSceneId})`);
    const arrived = await editor.bothViewsKeepDrawing();
    const phaseWhileDrawing = await swarmPhase(editor);
    const sceneInfo = await editor.ask({op: "getViewInfo", view: "scene"});
    expect(drawsBoth(arrived) && phaseWhileDrawing === SWARM_PLAYING_PHASE && sceneInfo.screenWidth > 0,
        `${label}: the Scene and Game views both draw while the game plays and the game keeps playing (${framesText(arrived)}, phase ${JSON.stringify(phaseWhileDrawing)}, scene view ${sceneInfo.screenWidth} wide)`);
    const playUnit = await pixelsPerScreenUnitIn(editor);
    expect(playUnit === SWARM_GAME_VIEW_PIXELS_PER_SCREEN_UNIT,
        `${label}: in play the game fits its arena to the game view at ${SWARM_GAME_VIEW_PIXELS_PER_SCREEN_UNIT} px per unit (${JSON.stringify(playUnit)})`);
    const cameraReports = gameCameraReports(editor.events);
    expect(cameraReports.length === 0, `${label}: opening scenes and switching to ${SWARM_GAMEPLAY_SCENE} in play never report a missing game camera (${JSON.stringify(cameraReports)})`);
    await editor.ask({op: "setMode", mode: "edit"});
    const stopped = await editor.ask({op: "listEntities"});
    const stoppedUnit = await pixelsPerScreenUnitIn(editor);
    expect(stoppedUnit === editUnit,
        `${label}: stopping play puts the pixel settings back as they were before play (${JSON.stringify(editUnit)} -> ${JSON.stringify(playUnit)} -> ${JSON.stringify(stoppedUnit)})`);
    const namesOf = (listing: ListEntitiesResult) => listing.entities.map(entity => entity.name);
    expect(stopped.activeSceneId === opened.activeSceneId && sameJson(namesOf(stopped), namesOf(opened)),
        `${label}: stopping play restores the scene the editor opened (active scene ${stopped.activeSceneId}, ${stopped.entities.length} entities)`);
}

interface ShownBanner {
    readonly enabled: boolean;
    readonly text: SceneJsonValue | undefined;
}

async function swarmBanner(editor: EditorWorld): Promise<ShownBanner | undefined> {
    const hud = (await editor.ask({op: "listEntities"})).entities.find(entity => entity.componentTypeNames.includes(SWARM_HUD_COMPONENT));
    if (hud === undefined) return undefined;
    const banner = await editor.fieldOf(hud.entity, SWARM_HUD_COMPONENT, SWARM_HUD_BANNER_FIELD);
    if (typeof banner !== "number") return undefined;
    const details: EditorEntityDetails = await editor.ask({op: "getEntity", entity: banner as Entity});
    const text = details.components.find(component => component.typeName === UI_TEXT_COMPONENT)?.fields[UI_TEXT_FIELD] as SceneJsonValue | undefined;
    return {enabled: details.enabled, text};
}

function showsText(banner: ShownBanner | undefined): boolean {
    return banner !== undefined && banner.enabled && typeof banner.text === "string" && banner.text.length > 0;
}

async function verifyTitleBannerOnEveryPlay(editor: EditorWorld, label: string): Promise<void> {
    for (let play = 1; play <= TITLE_BANNER_PLAYS; play++) {
        await editor.ask({op: "setMode", mode: "play"});
        const shown = await waitUntil(async () => showsText(await swarmBanner(editor)));
        expect(shown, `${label}: play ${play} after a stop shows the title banner again (${JSON.stringify(await swarmBanner(editor))})`);
        await editor.ask({op: "setMode", mode: "edit"});
    }
}

async function verifySwarm(project: BuiltProject): Promise<void> {
    const label = "Swarm editor";
    const editor = new EditorWorld(project, "the Swarm editor");
    try {
        await verifyStartsInEditMode(editor, label);
        await verifySchemas(editor, label, ["Ship", "Enemy", "Bullet", "Velocity", "Lifetime", "Spark", "SwarmHud", "Sprite"]);
        await verifyResourceSchemas(editor, label, [SWARM_STATE_RESOURCE, SWARM_CONFIG_RESOURCE, SPRITE_PIXEL_PASS_SETTINGS_RESOURCE]);
        const config = await editor.ask({op: "getResource", typeName: SWARM_CONFIG_RESOURCE});
        expect(config.dataAssetPath === SWARM_CONFIG_PATH, `${label}: ${SWARM_CONFIG_RESOURCE} is loaded from ${SWARM_CONFIG_PATH} (${config.dataAssetPath})`);
        await openStartScene(editor, project, label, SWARM_GAMEPLAY_SCENE);
        const ship = await editor.entityNamed(SHIP_NAME);
        expect(ship !== undefined && ship.componentTypeNames.includes("Ship") && ship.componentTypeNames.includes("Sprite"),
            `${label}: the gameplay scene has the ship with its Ship and Sprite components`);
        if (ship !== undefined) await verifyColliderGizmo(editor, label, ship.entity, SHIP_NAME);
        await verifySwarmGate(editor, label);
        await verifyTitleBannerOnEveryPlay(editor, label);
        const restoredShip = await editor.entityNamed(SHIP_NAME);
        expect(restoredShip !== undefined, `${label}: stopping play restores the ship of the opened scene`);
        if (restoredShip !== undefined) await verifySpritePatternEdit(editor, label, restoredShip.entity, SHIP_NAME);
        await verifySaveLoad(editor, label, SHIP_NAME);
        await verifyDomainReload(project, editor, label, SHIP_NAME);
        await verifyUneditedSaves(editor, project, label);
        editor.expectNoErrors(label);
    } catch (error) {
        expect(false, `${label}: ${errorText(error)}`);
    } finally {
        editor.dispose();
    }
}

async function plays(editor: EditorWorld, key: Key): Promise<PlayedHostCommand | undefined> {
    const before = editor.soundCommands(AUDIO_OPCODES.play).length;
    editor.press(key);
    await waitUntil(() => editor.soundCommands(AUDIO_OPCODES.play).length > before);
    return editor.soundCommands(AUDIO_OPCODES.play)[before];
}

async function verifyAudio(project: BuiltProject): Promise<void> {
    const label = "Audio editor";
    const editor = new EditorWorld(project, "the audio editor");
    const reloaded = new EditorWorld(project, "the audio editor (reloaded)");
    try {
        expect(await waitUntil(() => editor.started && reloaded.started), `${label}: the worker reports ready`);
        editor.press(BEEP_KEY);
        expect(await editor.framesPass(EDIT_FRAMES_AFTER_KEY) && editor.soundCommands(AUDIO_OPCODES.play).length === 0, `${label}: the beep key plays nothing in edit mode`);
        await editor.ask({op: "setMode", mode: "play"});
        const beep = await plays(editor, BEEP_KEY), hum = await plays(editor, HUM_KEY);
        expect(beep !== undefined && beep.fields[PLAY_FIELDS.loop] !== LOOPING, `${label}: the beep key plays its sound once in play mode (${JSON.stringify(beep?.fields)})`);
        expect(hum !== undefined && hum.fields[PLAY_FIELDS.loop] === LOOPING, `${label}: the hum key starts a looping sound (${JSON.stringify(hum?.fields)})`);

        await reloaded.ask(importSnapshotRequest(await editor.ask({op: "exportSnapshot"})));
        expect(await plays(reloaded, BEEP_KEY) !== undefined, `${label}: after a hot reload in play mode the reloaded game plays the beep`);

        const suspends = editor.soundCommands(AUDIO_OPCODES.suspend).length;
        await editor.ask({op: "setMode", mode: "paused"});
        expect(await waitUntil(() => editor.soundCommands(AUDIO_OPCODES.suspend).length > suspends) && editor.soundCommands(AUDIO_OPCODES.stopAll).length === 0,
            `${label}: Pause suspends the sounds without stopping them`);
        await editor.ask({op: "setMode", mode: "edit"});
        await editor.ask({op: "setMode", mode: "play"});
        expect(await waitUntil(() => editor.soundCommands(AUDIO_OPCODES.stopAll).length === 1), `${label}: the next Play ends the sounds left from the last one`);
        editor.expectNoErrors(label);
        editor.dispose();
        expect(editor.soundsClosed, `${label}: closing the world ends every sound it still plays`);
        reloaded.expectNoErrors(`${label} (reloaded)`);
    } catch (error) {
        expect(false, `${label}: ${errorText(error)}`);
    } finally {
        reloaded.dispose();
        editor.dispose();
    }
}

async function verifyTerminalTargetSwitch(server: ProjectServer): Promise<void> {
    const label = "2D editor on the terminal target";
    const project = await buildProject(server, "demo/2d", label, TERMINAL);
    if (project === undefined) return;
    const editor = new EditorWorld(project, "the 2D editor built for the terminal");
    try {
        await verifyStartsInEditMode(editor, label);
        const player = await editor.entityNamed(PLAYER_NAME);
        expect(player !== undefined, `${label}: listEntities has the player ${PLAYER_NAME}`);
        if (player === undefined) return;
        await editor.ask({op: "setField", entity: player.entity, typeName: "LocalPosition", key: "xyz", value: PLAYER_EDITED_XYZ});
        editor.press(Key.Right);
        expect(await editor.framesPass(EDIT_FRAMES_AFTER_KEY), `${label}: ${EDIT_FRAMES_AFTER_KEY} edit frames passed after pressing Right`);
        const editX = (await editor.fieldOf(player.entity, "LocalPosition", "xyz") as number[])[X_COMPONENT];
        expect(editX === PLAYER_EDITED_XYZ[X_COMPONENT], `${label}: an arrow key does not move the player in edit mode (x ${editX})`);
        await editor.ask({op: "setMode", mode: "play"});
        editor.press(Key.Right);
        const moved = await waitUntil(async () => (await editor.fieldOf(player.entity, "LocalPosition", "xyz") as number[])[X_COMPONENT] === PLAYER_MOVED_X);
        expect(moved, `${label}: the same arrow key moves the player in play mode (x ${PLAYER_EDITED_XYZ[X_COMPONENT]} -> ${PLAYER_MOVED_X})`);
        await editor.ask({op: "setMode", mode: "edit"});
        const arrived = await editor.bothViewsKeepDrawing();
        expect(drawsBoth(arrived), `${label}: the Scene and Game views both draw through the one cells backend (${framesText(arrived)})`);
        for (const view of EDITOR_VIEWS) await verifyPickingNamed(editor, label, PLAYER_NAME, view);
        const switched = await postJson<BuildProjectResult>(server, `${project.id}/build`, {gameTarget: WEB_PIXELS});
        const switchedBundle = server.bundlePathOf(project.id);
        expect(isBuildSuccess(switched) && sameGameTarget(switched.gameTarget, WEB_PIXELS) && switchedBundle !== project.bundlePath,
            `${label}: switching to web pixels builds that target's bundle beside the terminal one (${JSON.stringify(switched)})`);
        if (!isBuildSuccess(switched) || switchedBundle === undefined) return;
        verifySimulatedBundle(switchedBundle, WEB_PIXELS, `${label} switched to web pixels`);
        await verifyDomainReload({...project, bundlePath: switchedBundle, gameTarget: WEB_PIXELS}, editor, `${label} switched to web pixels`, PLAYER_NAME);
        editor.expectNoErrors(label);
    } catch (error) {
        expect(false, `${label}: ${errorText(error)}`);
    } finally {
        editor.dispose();
    }
}

function removeCamerasFromStarterScene(folder: string): void {
    const path = join(folder, ...STARTER_SCENE_FILE.split("/"));
    const document = parseSceneDocument(readFileSync(path, "utf8"));
    const marker: SceneEntityRecord = {
        id: Math.max(FIRST_SCENE_ENTITY_ID, ...document.entities.map(record => record.id + 1)),
        name: MARKER_NAME,
        enabled: true,
        components: {LocalPosition: {xyz: MARKER_XYZ}},
    };
    const entities = [...document.entities.filter(record => record.components[CAMERA_COMPONENT] === undefined), marker];
    writeFileSync(path, JSON.stringify({...document, entities}));
}

async function markerDetails(editor: EditorWorld): Promise<EditorEntityDetails | undefined> {
    const marker = await editor.entityNamed(MARKER_NAME);
    return marker === undefined ? undefined : await editor.ask({op: "getEntity", entity: marker.entity});
}

async function verifyCameraLessWorker(project: BuiltProject, label: string): Promise<void> {
    const editor = new EditorWorld(project, "the camera-less scene");
    try {
        expect(await waitUntil(() => editor.started), `${label}: the worker reports ready`);
        const listed = (await editor.ask({op: "listEntities"})).entities;
        expect(listed.some(entity => entity.name === MARKER_NAME) && !listed.some(entity => entity.componentTypeNames.includes(CAMERA_COMPONENT)),
            `${label}: the start scene is open with its entities and no camera (${listed.map(entity => entity.name).join(", ")})`);
        const arrived = await editor.bothViewsKeepDrawing();
        expect(editor.gameFrames === 0 && editor.sceneFrames === 0,
            `${label}: no frame is drawn in either view without a camera (${editor.gameFrames} game and ${editor.sceneFrames} scene frames in all, ${framesText(arrived)})`);
        expect(editor.readyReports === 1, `${label}: ready is reported once (${editor.readyReports})`);
        expect(await waitUntil(() => sameJson(gameCameraReports(editor.events), MISSING_ONLY)),
            `${label}: the world reports the missing game camera once (${JSON.stringify(gameCameraReports(editor.events))})`);
        const added = await editor.ask({op: "createEntity", name: ADDED_CAMERA_NAME, components: {Camera: {}, LocalPosition: {xyz: [0, 0, 0]}}});
        expect(await waitUntil(() => sameJson(gameCameraReports(editor.events), MISSING_THEN_ADDED)),
            `${label}: adding a camera reports it present (${JSON.stringify(gameCameraReports(editor.events))})`);
        await editor.ask({op: "destroyEntity", entity: added.entity});
        expect(await waitUntil(() => sameJson(gameCameraReports(editor.events), MISSING_ADDED_REMOVED)),
            `${label}: removing it reports the camera missing again (${JSON.stringify(gameCameraReports(editor.events))})`);
        editor.expectNoErrors(label);
    } finally {
        editor.dispose();
    }
}

async function verifyCameraLessHotReload(project: BuiltProject, label: string): Promise<void> {
    const opened = new EditorWorld(project, label);
    const reloaded = new EditorWorld(project, `${label} (reloaded)`);
    try {
        expect(await waitUntil(() => opened.started && reloaded.started), `${label}: the world and the one a hot reload starts beside it both open without a camera`);
        const before = await markerDetails(opened);
        const exported = await opened.ask({op: "exportSnapshot"});
        const imported = await reloaded.ask(importSnapshotRequest(exported));
        const remap = entityRemapOf(exported, imported);
        const after = await markerDetails(reloaded);
        const xyz = after?.components.find(component => component.typeName === "LocalPosition")?.fields.xyz;
        expect(before !== undefined && after?.entity === remap.get(before.entity) && sameJson(xyz, MARKER_XYZ),
            `${label}: the hot-reloaded world holds the imported scene, ${MARKER_NAME} remapped with its position (${JSON.stringify(xyz)})`);
        const gameFrames = opened.gameFrames + reloaded.gameFrames, sceneFrames = opened.sceneFrames + reloaded.sceneFrames;
        expect(gameFrames === 0 && sceneFrames === 0, `${label}: neither world drew a frame in either view (${gameFrames} game and ${sceneFrames} scene frames)`);
        expect(await waitUntil(() => sameJson(gameCameraReports(reloaded.events), MISSING_ONLY)),
            `${label}: the hot-reloaded world reports the missing game camera on its own (${JSON.stringify(gameCameraReports(reloaded.events))})`);
        opened.expectNoErrors(label);
        reloaded.expectNoErrors(`${label} (reloaded)`);
    } finally {
        reloaded.dispose();
        opened.dispose();
    }
}

async function verifyCameraLessScene(server: ProjectServer, folder: string): Promise<void> {
    const label = "Camera-less scene";
    try {
        const created = await postJson<OpenProjectResult>(server, "create", {path: folder, name: CAMERA_LESS_PROJECT_NAME});
        expect(created.validation.ok, `${label}: a new project is created from the template (${JSON.stringify(created.validation)})`);
        removeCamerasFromStarterScene(folder);
        const project = await buildProject(server, folder, label);
        if (project === undefined) return;
        await verifyCameraLessWorker(project, label);
        await verifyCameraLessHotReload(project, label);
    } catch (error) {
        expect(false, `${label}: ${errorText(error)}`);
    }
}

async function main(): Promise<void> {
    if (typeof (globalThis as {Worker?: unknown}).Worker !== "function") {
        skipFile("this runtime has no Web Worker global");
        return;
    }
    if (process.argv.includes(DIST_FLAG)) {
        skipFile("the editor builds project workers on demand, so a built site holds none to run");
        return;
    }
    if (process.versions.bun === undefined) {
        skipFile("building project workers needs bun");
        return;
    }

    mkdirSync(FIXTURE_PARENT, {recursive: true});
    const cameraLessFolder = mkdtempSync(join(FIXTURE_PARENT, CAMERA_LESS_FIXTURE_PREFIX));
    const server = createBuildingProjectServer();
    try {
        const project2d = await buildProject(server, "demo/2d", "2D editor");
        const project3d = await buildProject(server, "demo/3d", "3D editor");
        const projectSwarm = await buildProject(server, "demo/swarm", "Swarm editor");
        const projectAudio = await buildProject(server, AUDIO_PROJECT_PATH, "Audio editor");
        if (project2d !== undefined) await verify2d(project2d);
        if (project3d !== undefined) await verify3d(project3d);
        if (projectSwarm !== undefined) await verifySwarm(projectSwarm);
        if (projectAudio !== undefined) await verifyAudio(projectAudio);
        await verifyTerminalTargetSwitch(server);
        await verifyCameraLessScene(server, cameraLessFolder);
    } finally {
        server.close();
        rmSync(cameraLessFolder, {recursive: true, force: true, maxRetries: FIXTURE_REMOVAL_RETRIES});
    }
    finishTest("editor worker");
}

void main();
