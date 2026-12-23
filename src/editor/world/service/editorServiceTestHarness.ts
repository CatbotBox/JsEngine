import {expect} from "../../../engine/testing/harness";
import {MemoryPlatform} from "../../../engine/testing/memoryPlatform";
import type {MemoryFileSource} from "../../../engine/testing/memoryPlatform";
import {ManualFrameScheduler} from "../../../engine/testing/manualFrameScheduler";
import {sceneOf} from "../../../engine/testing/sceneDocuments";
import {App, EntityCommandBufferSystem, System} from "../../../engine/core";
import type {Entity, RequestedQuitHandling, SystemCtor, World} from "../../../engine/core";
import {Children} from "../../../engine/translation/children";
import {RenderingSystemGroup} from "../../../engine/rendering/renderingSystemGroup";
import {encodePpm} from "../../../engine/assets/image/ppm";
import {registerBuiltinImageDecoders} from "../../../engine/assets/image/builtinDecoders";
import {ComponentSchemaRegistry, FIRST_SCENE_ENTITY_ID, registerEngineComponentSchemas, sceneDocumentText} from "../../../engine/scene";
import type {SceneEntityRecord} from "../../../engine/scene";
import {isEditorEventMessage} from "../../editorProtocolGuards";
import type {EditorEntityDetails, EditorEntitySummary, EditorEvent, EditorRequest, EditorResultOf} from "../../editorProtocol";
import {EditorClient, EditorRequestError} from "../../model/editorClient";
import type {EditorEventSource, EditorSessionExtras} from "../../model/editorSession";
import {editorSessionOf} from "../../model/editorSession";
import {EditorWorkspace} from "../../model/editorWorkspace";
import type {EditorWorkspaceServices} from "../../model/editorWorkspace";
import {memoryWorkspaceServices} from "../../model/editorWorkspaceTestHarness";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import type {ProjectFileSystem} from "../../project/projectFileSystem";
import type {EditorNetworkServerHost} from "../editorNetworkServer";
import {attachEditorWorldService} from "../editorWorldService";
import type {EditorWorldService} from "../editorWorldService";

export const FRAME_INTERVAL_MS = 2;
export const SETTLE_FRAMES = 5;
export const SPRITE_PATH = "sprites/dot.ppm";
export const RED_PIXEL_RGBA = new Uint8Array([255, 0, 0, 255]);

const PROJECT_NAME = "Game";
const NO_START_SCENE = null;
const WAIT_TIMEOUT_MS = 3_000;
const POLL_INTERVAL_MS = 2;
const DELIVERY_DELAY_MS = 0;
const PRELOAD_DELAY_MS = 10;

export class GameplayCounterSystem extends System {
    public runs = 0;

    public onUpdate(): void {
        this.runs++;
    }
}

export class SwitchedOffGameplaySystem extends System {
    public runs = 0;

    public onUpdate(): void {
        this.runs++;
    }
}

export class RenderProbeSystem extends System {
    public frames = 0;

    override systemGroup() {
        return RenderingSystemGroup;
    }

    public onUpdate(): void {
        this.frames++;
    }
}

type MessageListener = (event: {readonly data: unknown}) => void;

export class MessagePipe {
    public failingResponses = 0;
    private readonly listeners: MessageListener[] = [];

    public listen(listener: MessageListener): void {
        this.listeners.push(listener);
    }

    public deliver(message: unknown): void {
        if (this.failingResponses > 0 && !isEditorEventMessage(message)) {
            this.failingResponses--;
            throw new Error("DataCloneError: simulated");
        }
        const data = structuredClone(message);
        setTimeout(() => {
            for (const listener of this.listeners) listener({data});
        }, DELIVERY_DELAY_MS);
    }
}

export interface Harnessed {
    readonly world: World;
    readonly platform: MemoryPlatform;
    readonly scheduler: ManualFrameScheduler;
    readonly registry: ComponentSchemaRegistry;
    readonly service: EditorWorldService;
    readonly client: EditorClient;
    readonly counter: GameplayCounterSystem;
    readonly switchedOff: SwitchedOffGameplaySystem;
    readonly probe: RenderProbeSystem;
    readonly toWorld: MessagePipe;
    readonly toPage: MessagePipe;
    readonly preloaded: string[][];
    readonly events: EditorEvent[];
    frameAfter(elapsedMs: number): void;
}

export interface EditorWorldOptions {
    readonly debugWorld?: boolean;
    readonly register?: (registry: ComponentSchemaRegistry) => void;
    readonly files?: Readonly<Record<string, string | Uint8Array>>;
    readonly drivenFrames?: boolean;
    readonly refetchFiles?: (paths: readonly string[]) => Promise<void>;
    readonly readProjectText?: (path: string) => Promise<string>;
    readonly gameplaySystems?: readonly SystemCtor<System>[];
    readonly systemsRecreatedOnStop?: readonly SystemCtor<System>[];
    readonly onFirstFrame?: () => void;
    readonly preloadsFinishWhen?: Promise<void>;
    readonly networkServer?: (world: World) => EditorNetworkServerHost;
}

export const LEVEL_PATH = "scenes/level.scene.json";
export const OTHER_PATH = "scenes/other.scene.json";
export const LEVEL_TEXT = savedSceneText(placed("Level", 0), placed("Door", 1, FIRST_SCENE_ENTITY_ID));

export interface WorkspaceSetup extends Partial<EditorWorkspaceServices> {
    readonly files?: ProjectFileSystem;
    readonly startScene?: string | null;
}

interface RunningEditorWorld {
    readonly harnessed: Harnessed;
    readonly stopDrivingFrames: () => void;
}

const HARNESS_GAMEPLAY_SYSTEMS: readonly SystemCtor<System>[] = [GameplayCounterSystem, SwitchedOffGameplaySystem];
const NO_EXTRA_GAMEPLAY_SYSTEMS: readonly SystemCtor<System>[] = [];
const NO_FRAME_DRIVER = (): void => undefined;
const QUIT_WITHOUT_EDITOR: RequestedQuitHandling = "proceed";

const running: RunningEditorWorld[] = [];
const workspaces: EditorWorkspace[] = [];

export const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));

export function placed(name: string, x: number, parentIdOrNone?: number): Partial<SceneEntityRecord> {
    return {name, components: {LocalPosition: {xyz: [x, 0, 0]}, ...parentIdOrNone === undefined ? {} : {Parent: {entity: parentIdOrNone}}}};
}

export function savedSceneText(...entities: readonly Partial<SceneEntityRecord>[]): string {
    return sceneDocumentText(sceneOf(...entities));
}

export function disposeEditorWorlds(): void {
    for (const workspace of workspaces.splice(0)) workspace.stop();
    for (const {harnessed, stopDrivingFrames} of running.splice(0)) {
        stopDrivingFrames();
        harnessed.client.close();
        harnessed.service.detach();
    }
}

function driveOneTickPerFrame(harnessed: Harnessed): () => void {
    const driver = setInterval(() => {
        if (harnessed.scheduler.running) harnessed.frameAfter(harnessed.world.loopTiming.tickDeltaMs);
    }, FRAME_INTERVAL_MS);
    return () => clearInterval(driver);
}

function refetchedFrom(readTextOrNone: EditorWorldOptions["readProjectText"], files: MemoryFileSource): EditorWorldOptions["refetchFiles"] {
    if (readTextOrNone === undefined) return undefined;
    return async paths => {
        for (const path of paths) files.set(path, await readTextOrNone(path));
    };
}

export function eventsOf(harnessed: Harnessed): EditorEventSource {
    return {
        onEvent: listener => {
            let listening = true;
            harnessed.toPage.listen(({data}) => {
                if (listening && isEditorEventMessage(data)) listener(data.event);
            });
            return () => listening = false;
        },
    };
}

export function editorWorld(populate: (world: World) => void = () => undefined, options: EditorWorldOptions = {}): Harnessed {
    const scheduler = new ManualFrameScheduler();
    const platform = new MemoryPlatform({files: {[SPRITE_PATH]: encodePpm(1, 1, RED_PIXEL_RGBA), ...options.files}, frameScheduler: scheduler});
    let attachedService: EditorWorldService | undefined;
    const app = new App({platform, handleRequestedQuit: () => attachedService?.handleRequestedQuit() ?? QUIT_WITHOUT_EDITOR});
    const world = options.debugWorld === true ? app.createDebugWorld() : app.createWorld();
    world.ensureSystemExists(EntityCommandBufferSystem);
    const probe = world.getOrCreateSystem(RenderProbeSystem);
    const counter = world.getOrCreateSystem(GameplayCounterSystem);
    const switchedOff = world.getOrCreateSystem(SwitchedOffGameplaySystem);
    switchedOff.enabled = false;
    populate(world);

    const registry = new ComponentSchemaRegistry();
    registerBuiltinImageDecoders();
    registerEngineComponentSchemas(registry);
    options.register?.(registry);
    const toWorld = new MessagePipe();
    const toPage = new MessagePipe();
    const preloaded: string[][] = [];
    const events: EditorEvent[] = [];
    toPage.listen(event => {
        if (isEditorEventMessage(event.data)) events.push(event.data.event);
    });
    const service = attachEditorWorldService({
        postMessage: message => toPage.deliver(message),
        addEventListener: (_type, listener) => toWorld.listen(listener),
    }, world, registry, {
        refetchFiles: options.refetchFiles ?? refetchedFrom(options.readProjectText, platform.files as MemoryFileSource),
        onFirstFrame: options.onFirstFrame,
        networkServer: options.networkServer?.(world),
        gameplaySystems: [...HARNESS_GAMEPLAY_SYSTEMS, ...options.gameplaySystems ?? NO_EXTRA_GAMEPLAY_SYSTEMS],
        systemsRecreatedOnStop: options.systemsRecreatedOnStop,
        preloadAssets: async paths => {
            preloaded.push([...paths]);
            await (options.preloadsFinishWhen ?? sleep(PRELOAD_DELAY_MS));
        },
    });
    attachedService = service;
    const client = new EditorClient({
        postMessage: message => toWorld.deliver(message),
        addEventListener: (_type, listener) => toPage.listen(listener),
    });
    const harnessed: Harnessed = {
        world, platform, scheduler, registry, service, client, counter, switchedOff, probe, toWorld, toPage, preloaded, events,
        frameAfter(elapsedMs: number): void {
            platform.advance(elapsedMs);
            scheduler.frame(platform.now());
        },
    };
    const stopDrivingFrames = options.drivenFrames === false ? NO_FRAME_DRIVER : driveOneTickPerFrame(harnessed);
    running.push({harnessed, stopDrivingFrames});
    return harnessed;
}

export function workspaceOver(harnessed: Harnessed, {files = new MemoryProjectTree(), startScene = NO_START_SCENE, ...services}: WorkspaceSetup = {}, extras?: EditorSessionExtras): EditorWorkspace {
    const session = editorSessionOf({client: harnessed.client, events: eventsOf(harnessed)}, {files, project: {name: PROJECT_NAME, startScene}}, extras);
    const workspace = new EditorWorkspace(session, {...memoryWorkspaceServices(), ...services});
    workspaces.push(workspace);
    return workspace;
}

export function ask<R extends EditorRequest>(harnessed: Harnessed, request: R): Promise<EditorResultOf<R>> {
    return harnessed.client.request(request);
}

export async function entityNames(harnessed: Harnessed): Promise<(string | null)[]> {
    return (await ask(harnessed, {op: "listEntities"})).entities.map(entity => entity.name);
}

export async function failureOf(promise: Promise<unknown>): Promise<string> {
    try {
        await promise;
    } catch (error) {
        expect(error).toBeInstanceOf(EditorRequestError);
        return (error as Error).message;
    }
    throw new Error("expected the editor request to fail");
}

export async function waitUntil(condition: () => boolean): Promise<boolean> {
    const deadline = performance.now() + WAIT_TIMEOUT_MS;
    while (!condition()) {
        if (performance.now() > deadline) return false;
        await sleep(POLL_INTERVAL_MS);
    }
    return true;
}

export async function framesPass(harnessed: Harnessed, frames: number = SETTLE_FRAMES): Promise<boolean> {
    const target = harnessed.probe.frames + frames;
    return waitUntil(() => harnessed.probe.frames >= target);
}

export function byName(entities: readonly EditorEntitySummary[], name: string): EditorEntitySummary | undefined {
    return entities.find(entity => entity.name === name);
}

export function fieldsOf(details: EditorEntityDetails, typeName: string): {readonly [key: string]: unknown} | undefined {
    return details.components.find(component => component.typeName === typeName)?.fields;
}

export function childrenOf(world: World, parent: Entity): readonly Entity[] {
    return world.entityManager.getComponent<Children>(parent, Children)?.children ?? [];
}
