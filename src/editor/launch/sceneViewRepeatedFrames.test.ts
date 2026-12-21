import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import type {Entity, World} from "../../engine/core";
import {Camera} from "../../engine/rendering/camera";
import {Sprite} from "../../engine/rendering/2d/sprite";
import {SpriteImage} from "../../engine/rendering/2d/spriteImage";
import {LocalPosition, LocalToWorld} from "../../engine/translation";
import {GpuSpritePassSystem} from "../../backends/gpu/2d/gpuSpritePassSystem";
import {gpuCanvasPresenterFactory, GpuCanvasPixelPresenter} from "../../backends/gpu/gpuCanvasPixelPresenter";
import {GpuDeviceResource} from "../../backends/gpu/gpuDeviceResource";
import {GpuFrame} from "../../backends/gpu/gpuFrame";
import {repeatedFrameSkipping} from "../../backends/gpu/gpuRepeatedFrames";
import type {GpuCanvasSurface} from "../../backends/gpu/gpuTypes";
import type {GpuWorldViewFrame} from "../../backends/gpu/gpuWorldViewFrame";
import {GpuWorldViewTargets} from "../../backends/gpu/gpuWorldViewTargets";
import type {GpuWorldViewBinder} from "../../backends/gpu/gpuWorldViewTargets";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice} from "../../backends/gpu/testing/fakeGpuDevice";
import {MemoryPixelPresenter} from "../../backends/pixels/memoryPixelPresenter";
import {PixelPresenterResource} from "../../backends/pixels/pixelPresenterResource";
import {PixelRenderSettings} from "../../backends/pixels/pixelRenderSettings";
import {SpritePixelPassSettings} from "../../backends/pixels/2d/spritePixelPassSettings";
import type {PixelSurfaceSize} from "../../hosts/web/worldWorkerProtocol";
import type {EditorFrameInfo, EditorVec3} from "../editorProtocol";
import {ProjectSceneView} from "../model/projectSceneView";
import type {SceneViewPort} from "../model/sceneViewLink";
import {FIRST_SCENE_VIEW} from "../project/dockPanelIds";
import {ask, disposeEditorWorlds, editorWorld} from "../world/service/editorServiceTestHarness";
import type {Harnessed} from "../world/service/editorServiceTestHarness";
import {SceneViewChannel} from "./sceneViewChannel";
import type {SceneViewScope} from "./sceneViewChannel";
import type {SceneViewPageMessage, SceneViewWorkerMessage} from "./sceneViewProtocol";

const FORMAT: GPUTextureFormat = "bgra8unorm";
const SCENE_SURFACE: PixelSurfaceSize = {kind: "pixels", widthPx: 80, heightPx: 60};
const HOST_SIZE = {widthPx: 64, heightPx: 48};
const RED = 0xFF0000;
const SETTLE_FRAMES = 3;
const IDLE_FRAMES = 12;
const NO_POSTS = 0;
const ONE_POST = 1;
const MOVED_CAMERA: EditorVec3 = [2, 1, 0];
const IDENTITY_ROTATION: readonly [number, number, number, number] = [0, 0, 0, 1];
const SKIPPING_REPEATS = "skipping repeats";
const DRAWING_EVERY_FRAME = "drawing every frame";
const PROJECT_NAME = "Project";

type RepeatedFrames = typeof SKIPPING_REPEATS | typeof DRAWING_EVERY_FRAME;
type MessageListener = (event: {readonly data: unknown}) => void;

function releaseNothing(): void {
}

const TEXTURE_BINDER: GpuWorldViewBinder<GPUTexture> = {bind: texture => texture, unbind: releaseNothing};

function ignore(): void {
}

const nextTask = (): Promise<void> => new Promise<void>(done => setTimeout(done, 0));

class FakeBitmap {
    public closed = false;

    public constructor(public readonly width: number, public readonly height: number) {
    }

    public close(): void {
        this.closed = true;
    }
}

class FakeOffscreenCanvas implements GpuCanvasSurface {
    public constructor(public width: number, public height: number) {
    }

    public transferToImageBitmap(): FakeBitmap {
        return new FakeBitmap(this.width, this.height);
    }
}

type BrowserGlobals = {OffscreenCanvas?: unknown};

async function withOffscreenCanvas(body: () => Promise<void>): Promise<void> {
    const scope = globalThis as BrowserGlobals;
    const previous = scope.OffscreenCanvas;
    scope.OffscreenCanvas = FakeOffscreenCanvas;
    try {
        await body();
    } finally {
        if (previous === undefined) delete scope.OffscreenCanvas;
        else scope.OffscreenCanvas = previous;
    }
}

class SceneViewBridge implements SceneViewPort {
    public readonly posted: SceneViewWorkerMessage[] = [];
    private readonly workerListeners: MessageListener[] = [];
    private readonly pageListeners = new Set<MessageListener>();

    public get worker(): SceneViewScope {
        return {postMessage: message => this.toPage(message), addEventListener: (_type, listener) => this.workerListeners.push(listener)};
    }

    public postMessage(message: SceneViewPageMessage): void {
        for (const listener of this.workerListeners) listener({data: message});
    }

    public addEventListener(_type: "message", listener: MessageListener): void {
        this.pageListeners.add(listener);
    }

    public removeEventListener(_type: "message", listener: MessageListener): void {
        this.pageListeners.delete(listener);
    }

    public postsOf(kind: SceneViewWorkerMessage["kind"]): number {
        return this.posted.filter(message => message.kind === kind).length;
    }

    private toPage(message: SceneViewWorkerMessage): void {
        this.posted.push(message);
        for (const listener of [...this.pageListeners]) listener({data: message});
    }
}

interface SceneRig {
    readonly harnessed: Harnessed;
    readonly device: FakeGpuDevice;
    readonly pageDevice: FakeGpuDevice;
    readonly pageTargets: GpuWorldViewTargets<GPUTexture>;
    readonly bridge: SceneViewBridge;
    readonly sceneView: ProjectSceneView;
    readonly infos: EditorFrameInfo[];
    readonly sprite: Entity;
}

function populated(world: World, device: FakeGpuDevice, repeatedFrames: RepeatedFrames): Entity {
    const skipping = repeatedFrames === SKIPPING_REPEATS ? repeatedFrameSkipping(device) : undefined;
    const drawingDevice = skipping?.device ?? device;
    const gameCanvas = new FakeCanvas();
    const gpu = new GpuDeviceResource(drawingDevice, new GpuFrame(device, new FakeCanvasContext(gameCanvas, FORMAT), gameCanvas, FORMAT), releaseNothing, target => {
        const canvas = target as unknown as GpuCanvasSurface;
        return new GpuFrame(drawingDevice, new FakeCanvasContext(canvas, FORMAT), canvas, FORMAT, releaseNothing, skipping?.frameRepeats());
    });
    world.resources.insert(gpu);
    world.resources.insert(new PixelPresenterResource(new GpuCanvasPixelPresenter(new MemoryPixelPresenter(HOST_SIZE), gpu, ignore)));
    world.resources.insert(new PixelRenderSettings());
    world.resources.insert(new SpritePixelPassSettings());
    const entityManager = world.entityManager;
    entityManager.createEntity("gameCamera", [new Camera(), new LocalPosition(), new LocalToWorld()]);
    const sprite = entityManager.createEntity("sprite", [new Sprite(SpriteImage.fromPattern(["RR", "RR"], {R: RED})), new LocalPosition(), new LocalToWorld()]);
    world.getOrCreateSystem(GpuSpritePassSystem);
    return sprite;
}

function sceneRig(repeatedFrames: RepeatedFrames): SceneRig {
    const device = new FakeGpuDevice();
    let sprite: Entity | undefined;
    const harnessed = editorWorld(world => {
        sprite = populated(world, device, repeatedFrames);
    }, {drivenFrames: false});
    const service = harnessed.service;
    const gpu = harnessed.world.resources.get(GpuDeviceResource);
    const bridge = new SceneViewBridge();
    new SceneViewChannel(bridge.worker).attach({
        backend: "gpu",
        canvasPresenter: gpuCanvasPresenterFactory(gpu),
        open: (view, presenter) => service.showFramedView(view, presenter),
        close: view => service.closeFramedView(view),
        frameInfo: view => service.framedViewInfo(view),
    });
    const infos: EditorFrameInfo[] = [];
    const sceneView = new ProjectSceneView(FIRST_SCENE_VIEW, PROJECT_NAME, "gpu", ignore, info => infos.push(info));
    sceneView.frames.show(SCENE_SURFACE.widthPx, SCENE_SURFACE.heightPx);
    sceneView.attach(bridge);
    const pageDevice = new FakeGpuDevice();
    return {harnessed, device, pageDevice, pageTargets: new GpuWorldViewTargets(pageDevice, TEXTURE_BINDER), bridge, sceneView, infos, sprite: sprite!};
}

async function runFrames(rig: SceneRig, frames: number): Promise<void> {
    for (let frame = 0; frame < frames; frame++) {
        rig.harnessed.frameAfter(rig.harnessed.world.loopTiming.tickDeltaMs);
        rig.device.queue.completeSubmittedWork();
        await nextTask();
        const shown = rig.sceneView.frames.frame;
        if (shown !== undefined) rig.pageTargets.showing(rig.sceneView, shown as GpuWorldViewFrame);
        rig.sceneView.frames.frameShown();
    }
}

interface IdleCounts {
    readonly bitmapPosts: number;
    readonly pageCopies: number;
}

async function idleCounts(rig: SceneRig): Promise<IdleCounts> {
    await runFrames(rig, SETTLE_FRAMES);
    const bitmaps = rig.bridge.postsOf("bitmapFrame"), copies = rig.pageDevice.queue.externalImageCopies.length;
    await runFrames(rig, IDLE_FRAMES);
    return {bitmapPosts: rig.bridge.postsOf("bitmapFrame") - bitmaps, pageCopies: rig.pageDevice.queue.externalImageCopies.length - copies};
}

afterEach(disposeEditorWorlds);

describe("a gpu scene view that skips repeated frames", () => {
    test("an idle scene posts no bitmaps and the page copies none, where drawing every frame posts and copies one per frame", async () => {
        await withOffscreenCanvas(async () => {
            const skipping = await idleCounts(sceneRig(SKIPPING_REPEATS));
            const drawing = await idleCounts(sceneRig(DRAWING_EVERY_FRAME));
            expect([skipping, drawing]).toEqual([{bitmapPosts: NO_POSTS, pageCopies: NO_POSTS}, {bitmapPosts: IDLE_FRAMES, pageCopies: IDLE_FRAMES}]);
        });
    });

    test("a moved editor camera posts one bitmap that the page copies once, then the scene idles again", async () => {
        await withOffscreenCanvas(async () => {
            const rig = sceneRig(SKIPPING_REPEATS);
            await idleCounts(rig);
            const bitmaps = rig.bridge.postsOf("bitmapFrame"), copies = rig.pageDevice.queue.externalImageCopies.length;
            await ask(rig.harnessed, {op: "setEditorCamera", view: FIRST_SCENE_VIEW, position: MOVED_CAMERA, rotation: IDENTITY_ROTATION});
            await runFrames(rig, IDLE_FRAMES);
            expect([rig.bridge.postsOf("bitmapFrame") - bitmaps, rig.pageDevice.queue.externalImageCopies.length - copies]).toEqual([ONE_POST, ONE_POST]);
            expect(rig.infos.at(-1)?.presentedFrames).toBe(rig.bridge.postsOf("bitmapFrame") + rig.bridge.postsOf("repeatedFrame"));
        });
    });

    test("an idle scene's presented frame count still grows by one each frame, carried by repeated frames", async () => {
        await withOffscreenCanvas(async () => {
            const rig = sceneRig(SKIPPING_REPEATS);
            await idleCounts(rig);
            const presented = rig.infos.at(-1)?.presentedFrames ?? NO_POSTS, repeats = rig.bridge.postsOf("repeatedFrame");
            await runFrames(rig, IDLE_FRAMES);
            expect([(rig.infos.at(-1)?.presentedFrames ?? NO_POSTS) - presented, rig.bridge.postsOf("repeatedFrame") - repeats]).toEqual([IDLE_FRAMES, IDLE_FRAMES]);
        });
    });

    test("a selection the frame does not draw reaches the page as view info on a repeated frame, without a bitmap", async () => {
        await withOffscreenCanvas(async () => {
            const rig = sceneRig(SKIPPING_REPEATS);
            await idleCounts(rig);
            const bitmaps = rig.bridge.postsOf("bitmapFrame");
            await ask(rig.harnessed, {op: "setSelection", entities: [rig.sprite]});
            await runFrames(rig, IDLE_FRAMES);
            expect(rig.bridge.postsOf("bitmapFrame") - bitmaps).toBe(NO_POSTS);
            const info = rig.infos.at(-1);
            expect(info !== undefined && "bounds" in info ? info.bounds.map(bounds => bounds.entity) : []).toEqual([rig.sprite]);
        });
    });
});
