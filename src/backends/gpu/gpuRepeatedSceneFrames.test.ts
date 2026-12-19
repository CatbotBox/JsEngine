import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {DebugWorld} from "../../engine/core";
import type {Entity, World} from "../../engine/core";
import {Vec} from "../../engine/math/types/vec";
import {Camera} from "../../engine/rendering/camera";
import {FrameRedraw} from "../../engine/rendering/frameRedraw";
import {Sprite} from "../../engine/rendering/2d/sprite";
import {SpriteImage} from "../../engine/rendering/2d/spriteImage";
import {LocalPosition, LocalToWorld} from "../../engine/translation";
import {MemoryPixelPresenter} from "../pixels/memoryPixelPresenter";
import {RGBA_BYTES_PER_PIXEL} from "../pixels/pixelFrame";
import {PixelPresenterResource, PixelRenderTargets} from "../pixels/pixelPresenterResource";
import {PixelRenderSettings} from "../pixels/pixelRenderSettings";
import {SpritePixelPassSettings} from "../pixels/2d/spritePixelPassSettings";
import {GpuSpritePassSystem} from "./2d/gpuSpritePassSystem";
import {GpuCanvasPixelPresenter} from "./gpuCanvasPixelPresenter";
import {GpuDeviceResource} from "./gpuDeviceResource";
import type {GpuEntryPoint} from "./gpuDeviceResource";
import {GpuFrame} from "./gpuFrame";
import {MIN_RENDER_SCALE} from "./gpuMeshPassSettings";
import {repeatedFrameSkipping} from "./gpuRepeatedFrames";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice} from "./testing/fakeGpuDevice";

const FORMAT: GPUTextureFormat = "bgra8unorm";
const GAME_SIZE = {widthPx: 64, heightPx: 48};
const SCENE_SIZE = {widthPx: 80, heightPx: 60};
const RESIZED_SCENE = {widthPx: 96, heightPx: 60};
const BACKGROUND = 0x102030;
const RED = 0xFF0000;
const GREEN = 0x00FF00;
const IDLE_FRAMES = 10;
const SETTLE_STEPS = 2;
const SETTLE_PRESENTS = 2;
const ONE_PRESENT = 1;
const TWO_PRESENTS = 2;
const NO_FRAMES_IN_FLIGHT = 0;
const DISABLED = false;
const MOVED_CAMERA_X = 0.5;
const MOVED_SPRITE_X = 1;
const UNIT_PX = 1;

function releaseNothing(): void {
}

function ignore(): void {
}

const nextTask = (): Promise<void> => new Promise<void>(done => setTimeout(done, 0));

class SceneSurface extends MemoryPixelPresenter {
    public repeats = 0;

    public repeatPresentedFrame(): void {
        this.repeats++;
    }
}

interface SceneRig {
    readonly world: World;
    readonly device: FakeGpuDevice;
    readonly errors: unknown[];
    readonly gameContext: FakeCanvasContext;
    readonly sceneContext: FakeCanvasContext;
    readonly sceneFrame: GpuFrame;
    readonly scenePresenter: GpuCanvasPixelPresenter;
    readonly surface: SceneSurface;
    readonly reports: number[][];
    readonly sceneCamera: Entity;
    readonly sprite: Entity;
}

function image(color: number): SpriteImage {
    return SpriteImage.fromPattern(["CC", "CC"], {C: color});
}

function sceneRig(): SceneRig {
    const world = new DebugWorld({platform: new MemoryPlatform()});
    const errors: unknown[] = [];
    world.onStopped.add(event => errors.push(event.error));
    const device = new FakeGpuDevice();
    const skipping = repeatedFrameSkipping(device);
    const gameCanvas = new FakeCanvas();
    const gameContext = new FakeCanvasContext(gameCanvas, FORMAT);
    const gpu = new GpuDeviceResource(skipping.device, new GpuFrame(device, gameContext, gameCanvas, FORMAT));
    world.resources.insert(gpu);
    const host = new GpuCanvasPixelPresenter(new MemoryPixelPresenter(GAME_SIZE), gpu, ignore);
    world.resources.insert(new PixelPresenterResource(host));
    const sceneCanvas = new FakeCanvas();
    const sceneContext = new FakeCanvasContext(sceneCanvas, FORMAT);
    const sceneFrame = new GpuFrame(skipping.device, sceneContext, sceneCanvas, FORMAT, releaseNothing, skipping.frameRepeats());
    const surface = new SceneSurface(SCENE_SIZE);
    const reports: number[][] = [];
    const scenePresenter = new GpuCanvasPixelPresenter(surface, gpu, (x, y) => reports.push([x, y]), sceneFrame);
    const em = world.entityManager;
    em.createEntity("game camera", [new Camera(), new LocalToWorld(), new LocalPosition()]);
    const sceneCamera = em.createEntity("scene camera", [new Camera(), new LocalToWorld()]);
    em.setEnabledState(sceneCamera, DISABLED);
    const sprite = em.createEntity("sprite", [new Sprite(image(RED)), new LocalToWorld(), new LocalPosition()]);
    world.resources.insert(Object.assign(new PixelRenderSettings(), {backgroundColor: BACKGROUND}));
    world.resources.insert(new SpritePixelPassSettings());
    world.resources.insert(new PixelRenderTargets([{camera: sceneCamera, presenter: scenePresenter}, {camera: undefined, presenter: host}]));
    world.getOrCreateSystem(GpuSpritePassSystem);
    return {world, device, errors, gameContext, sceneContext, sceneFrame, scenePresenter, surface, reports, sceneCamera, sprite};
}

async function step(rig: SceneRig, times: number): Promise<void> {
    for (let i = 0; i < times; i++) {
        rig.world.step();
        rig.device.queue.completeSubmittedWork();
        await nextTask();
    }
}

function scenePresents(rig: SceneRig): number {
    return rig.sceneContext.currentTextures.length;
}

async function presentsOver(rig: SceneRig, frames: number): Promise<number> {
    const before = scenePresents(rig);
    await step(rig, frames);
    return scenePresents(rig) - before;
}

function poseAt(x: number): LocalToWorld {
    const pose = new LocalToWorld();
    pose.position = Vec.alloc3(x, 0, 0);
    return pose;
}

describe("a scene view on the gpu backend with repeated frames skipped", () => {
    test("an idle scene presents the empty frame before its sprite has bounds and the frame that draws it, then only repeats, while the game view presents every frame", async () => {
        const rig = sceneRig();
        await step(rig, SETTLE_STEPS);
        expect([scenePresents(rig), rig.reports.length]).toEqual([SETTLE_PRESENTS, SETTLE_PRESENTS]);
        const gameFrames = rig.gameContext.currentTextures.length, repeats = rig.surface.repeats;
        expect(await presentsOver(rig, IDLE_FRAMES)).toBe(0);
        expect(rig.errors).toEqual([]);
        expect([rig.reports.length, rig.surface.repeats - repeats]).toEqual([SETTLE_PRESENTS, IDLE_FRAMES]);
        expect(rig.gameContext.currentTextures.length - gameFrames).toBe(IDLE_FRAMES);
        expect([rig.sceneFrame.framesInFlight, rig.scenePresenter.backlogged()]).toEqual([NO_FRAMES_IN_FLIGHT, false]);
    });

    test("a moved scene camera presents one new frame, then repeats it", async () => {
        const rig = sceneRig();
        await step(rig, SETTLE_STEPS);
        rig.world.entityManager.setComponent(rig.sceneCamera, poseAt(MOVED_CAMERA_X));
        expect(await presentsOver(rig, IDLE_FRAMES)).toBe(ONE_PRESENT);
        expect(rig.errors).toEqual([]);
    });

    test("a moved sprite presents one new frame, then repeats it", async () => {
        const rig = sceneRig();
        await step(rig, SETTLE_STEPS);
        rig.world.entityManager.setComponent(rig.sprite, new LocalPosition(MOVED_SPRITE_X, 0, 0));
        expect(await presentsOver(rig, IDLE_FRAMES)).toBe(ONE_PRESENT);
    });

    test("a resized scene view presents one new frame at its new size, then repeats it", async () => {
        const rig = sceneRig();
        await step(rig, SETTLE_STEPS);
        rig.surface.resize(RESIZED_SCENE.widthPx, RESIZED_SCENE.heightPx);
        expect(await presentsOver(rig, IDLE_FRAMES)).toBe(ONE_PRESENT);
        expect(rig.sceneContext.currentTextures.at(-1)!.descriptor.size).toEqual({width: RESIZED_SCENE.widthPx, height: RESIZED_SCENE.heightPx});
    });

    test("a sprite with a newly loaded image presents again once its texture is uploaded", async () => {
        const rig = sceneRig();
        await step(rig, SETTLE_STEPS);
        const uploads = rig.device.queue.textureWrites.length;
        rig.world.entityManager.createEntity("new sprite", [new Sprite(image(GREEN)), new LocalToWorld(), new LocalPosition()]);
        expect(await presentsOver(rig, IDLE_FRAMES)).toBe(ONE_PRESENT);
        expect(rig.device.queue.textureWrites.length).toBeGreaterThan(uploads);
    });

    test("a requested redraw presents the next frame, and redrawing every frame presents them all", async () => {
        const rig = sceneRig();
        const redraw = new FrameRedraw();
        rig.world.resources.insert(redraw);
        await step(rig, SETTLE_STEPS);
        redraw.request();
        expect(await presentsOver(rig, IDLE_FRAMES)).toBe(ONE_PRESENT);
        redraw.redrawsEveryFrame = true;
        expect(await presentsOver(rig, IDLE_FRAMES)).toBe(IDLE_FRAMES);
    });

    test("a backlogged scene view skips frames while the game view writes, then repeats when nothing it draws changed", async () => {
        const rig = sceneRig();
        await step(rig, SETTLE_STEPS);
        rig.surface.isBacklogged = true;
        await step(rig, SETTLE_STEPS);
        rig.surface.isBacklogged = false;
        expect(await presentsOver(rig, IDLE_FRAMES)).toBe(0);
        rig.world.entityManager.setComponent(rig.sceneCamera, poseAt(MOVED_CAMERA_X));
        expect(await presentsOver(rig, IDLE_FRAMES)).toBe(ONE_PRESENT);
    });
});

class FakeWebGpuContext extends FakeCanvasContext {
    public configure(): void {
    }

    public unconfigure(): void {
    }
}

class FakeOffscreenCanvas extends FakeCanvas {
    public getContext(): FakeWebGpuContext {
        return new FakeWebGpuContext(this, FORMAT);
    }
}

class LosableFakeGpuDevice extends FakeGpuDevice {
    public readonly lost = new Promise<never>(ignore);

    public destroy(): void {
    }
}

function fakeEntryPoint(device: FakeGpuDevice): GpuEntryPoint {
    const adapter = {requestDevice: () => Promise.resolve(device)};
    return {requestAdapter: () => Promise.resolve(adapter), getPreferredCanvasFormat: () => FORMAT} as unknown as GpuEntryPoint;
}

function drawTwice(frame: GpuFrame): void {
    for (let drawn = 0; drawn < TWO_PRESENTS; drawn++) {
        frame.beginSpriteLayer(BACKGROUND, SCENE_SIZE.widthPx, SCENE_SIZE.heightPx, MIN_RENDER_SCALE).end();
        frame.finish({...SCENE_SIZE, rgba: new Uint8ClampedArray(SCENE_SIZE.widthPx * SCENE_SIZE.heightPx * RGBA_BYTES_PER_PIXEL), pixelsPerScreenUnitX: UNIT_PX, pixelsPerScreenUnitY: UNIT_PX});
    }
}

describe("requesting a gpu device with repeated frame skipping", () => {
    test("attached canvases skip repeated frames, the main canvas and a device requested without it present every frame", async () => {
        const device = new LosableFakeGpuDevice();
        const gpu = await GpuDeviceResource.request(new FakeOffscreenCanvas() as unknown as OffscreenCanvas, fakeEntryPoint(device), ignore, repeatedFrameSkipping);
        expect(gpu.device === device).toBe(false);
        drawTwice(gpu.frame);
        expect(device.queue.submissions.length).toBe(TWO_PRESENTS);
        drawTwice(gpu.frameOn(new FakeOffscreenCanvas() as unknown as OffscreenCanvas));
        expect(device.queue.submissions.length).toBe(TWO_PRESENTS + ONE_PRESENT);
        const plainDevice = new LosableFakeGpuDevice();
        const plain = await GpuDeviceResource.request(new FakeOffscreenCanvas() as unknown as OffscreenCanvas, fakeEntryPoint(plainDevice), ignore);
        expect(plain.device === plainDevice).toBe(true);
        drawTwice(plain.frameOn(new FakeOffscreenCanvas() as unknown as OffscreenCanvas));
        expect(plainDevice.queue.submissions.length).toBe(TWO_PRESENTS);
    });
});
