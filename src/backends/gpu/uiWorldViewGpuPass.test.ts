import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {createWorldViewScene, RecordingWorldViewSource} from "../../engine/testing/worldViewScene";
import type {ShownSize, WorldViewScene} from "../../engine/testing/worldViewScene";
import {World} from "../../engine/core/world";
import {Camera} from "../../engine/rendering/camera";
import {TextColor} from "../../engine/rendering/textColor";
import {UNSCALED_WORLD_VIEW, UiWorldView} from "../../engine/ui/node/uiWorldView";
import {MemoryPixelPresenter} from "../pixels/memoryPixelPresenter";
import {PixelFramebuffer} from "../pixels/pixelFramebuffer";
import {PIXELS_UI_PASSES} from "../pixels/pixelsUiPasses";
import {installGpuBackend} from "./gpuBackend";
import {GpuCanvasPixelPresenter} from "./gpuCanvasPixelPresenter";
import {GpuDeviceResource} from "./gpuDeviceResource";
import {GpuFrame} from "./gpuFrame";
import {GPU_UI_WORLD_VIEW_PASSES} from "./gpuUiWorldViewPasses";
import {ConsoleRecorder} from "./testing/consoleRecorder";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice} from "./testing/fakeGpuDevice";
import type {FakeRenderPass} from "./testing/fakeGpuDevice";
import {decodeUiGpuInstance} from "./testing/uiGpuReferenceRaster";
import type {DecodedUiGpuInstance} from "./testing/uiGpuReferenceRaster";
import {GPU_BUFFER_USAGE} from "./gpuTypes";
import {WORLD_VIEW_NAME} from "./gpuWorldViewTargets";
import {UI_GPU_DRAW_NAME} from "./ui/shaders/uiGpuDrawShader";
import {UI_GPU_INSTANCE_WORDS, UI_GPU_WORLD_VIEW} from "./ui/uiGpuInstances";
import {UiGpuPassSystem} from "./ui/uiGpuPassSystem";

const FORMAT: GPUTextureFormat = "bgra8unorm";
const SIZE = {widthPx: 240, heightPx: 160};
const SETTLE_STEPS = 3;
const VIEW_UNITS: ShownSize = {width: 10, height: 4};
const VIEW_WIDTH_PX = 80, VIEW_HEIGHT_PX = 64;
const PANEL_UNITS: ShownSize = {width: 12, height: 6};
const FRAME_WIDTH_PX = 40, FRAME_HEIGHT_PX = 32;
const BITMAP_SCALE = 2;
const DOUBLED = 2;
const NO_CALLS = 0;
const ONE_COPY = 1, TWO_COPIES = 2;
const DISABLED = false, ENABLED = true;
const FRAME_EXTENT = {left: 0, top: 0, right: FRAME_WIDTH_PX, bottom: FRAME_HEIGHT_PX};

const recorders: ConsoleRecorder[] = [];

afterEach(() => {
    for (const recorder of recorders.splice(0)) recorder.detach();
});

interface Rendered {
    readonly world: World;
    readonly device: FakeGpuDevice;
    readonly sceneOrNone: WorldViewScene | undefined;
}

function ignore(): void {
}

function bitmapFrame(): unknown {
    return {bitmap: {width: FRAME_WIDTH_PX * BITMAP_SCALE, height: FRAME_HEIGHT_PX * BITMAP_SCALE}, widthPx: FRAME_WIDTH_PX, heightPx: FRAME_HEIGHT_PX};
}

function nextTask(): Promise<void> {
    return new Promise(done => setTimeout(done, 0));
}

async function step(world: World, device: FakeGpuDevice): Promise<void> {
    world.step();
    device.queue.completeSubmittedWork();
    await nextTask();
}

async function settle(world: World, device: FakeGpuDevice): Promise<void> {
    for (let settled = 0; settled < SETTLE_STEPS; settled++) await step(world, device);
}

async function render(sourceOrNoView: RecordingWorldViewSource | undefined, pixelScale: number = UNSCALED_WORLD_VIEW): Promise<Rendered> {
    recorders.push(new ConsoleRecorder());
    const device = new FakeGpuDevice();
    const canvas = new FakeCanvas();
    const gpu = new GpuDeviceResource(device, new GpuFrame(device, new FakeCanvasContext(canvas, FORMAT), canvas, FORMAT));
    const world = new World({platform: new MemoryPlatform()});
    installGpuBackend(world, gpu, new GpuCanvasPixelPresenter(new MemoryPixelPresenter(SIZE), gpu, ignore), [...PIXELS_UI_PASSES, UiGpuPassSystem, ...GPU_UI_WORLD_VIEW_PASSES]);
    world.entityManager.createEntity("camera", [new Camera()]);
    const sceneOrNone = sourceOrNoView === undefined ? undefined : createWorldViewScene(world.entityManager, sourceOrNoView, VIEW_UNITS, PANEL_UNITS, TextColor.BLUE);
    if (sceneOrNone !== undefined) world.entityManager.getComponent<UiWorldView>(sceneOrNone.view, UiWorldView)!.pixelScale = pixelScale;
    await settle(world, device);
    return {world, device, sceneOrNone};
}

function uiPasses(device: FakeGpuDevice): FakeRenderPass[] {
    return device.submittedPasses.filter(pass => pass.callsOf("setPipeline").some(call => (call.args[0] as GPUObjectDescriptorBase).label === UI_GPU_DRAW_NAME));
}

function worldViewInstancesOf(device: FakeGpuDevice): DecodedUiGpuInstance[] {
    const [storage] = device.buffers.filter(buffer => buffer.descriptor.label === UI_GPU_DRAW_NAME && (buffer.descriptor.usage & GPU_BUFFER_USAGE.STORAGE) !== 0);
    const words = device.queue.writesTo(storage).at(-1)!.data as Uint32Array;
    const instances = Array.from({length: words.length / UI_GPU_INSTANCE_WORDS}, (_, index) => decodeUiGpuInstance(words, index));
    return instances.filter(instance => instance.kind === UI_GPU_WORLD_VIEW);
}

describe("UiWorldView on the gpu backend", () => {
    test("the view's frame is a world view instance of the UI pass, nothing is drawn into the overlay and no scissor is set", async () => {
        const source = new RecordingWorldViewSource();
        source.present(bitmapFrame());
        const {world, device} = await render(source);
        expect(world.resources.get(PixelFramebuffer).depthAt(FRAME_WIDTH_PX - 1, FRAME_HEIGHT_PX - 1)).toBe(Number.POSITIVE_INFINITY);
        expect(device.submittedPasses.some(pass => pass.callsOf("setScissorRect").length > NO_CALLS)).toBe(false);
        const [instance, ...others] = worldViewInstancesOf(device);
        expect([others.length, instance.rect, instance.clip, instance.textureSize]).toEqual([
            NO_CALLS, FRAME_EXTENT, FRAME_EXTENT, {x: FRAME_WIDTH_PX * BITMAP_SCALE, y: FRAME_HEIGHT_PX * BITMAP_SCALE},
        ]);
    });

    test("shows its source its size and every drawn frame, and copies each bitmap once and again only for a new frame", async () => {
        const source = new RecordingWorldViewSource();
        source.present(bitmapFrame());
        const {world, device} = await render(source);
        expect([source.shown, source.framesShown]).toEqual([{width: VIEW_WIDTH_PX, height: VIEW_HEIGHT_PX}, uiPasses(device).length]);
        const copies = device.queue.externalImageCopies;
        expect(copies.length).toBe(ONE_COPY);
        await settle(world, device);
        expect(copies.length).toBe(ONE_COPY);
        source.present(bitmapFrame());
        await step(world, device);
        expect([copies.length, copies[1].texture === copies[0].texture]).toEqual([TWO_COPIES, true]);
    });

    test("a pixel scale shows its source the view's size over the scale and stretches the instance over that many times the frame's pixels", async () => {
        const source = new RecordingWorldViewSource();
        source.present(bitmapFrame());
        const {device} = await render(source, DOUBLED);
        expect(source.shown).toEqual({width: VIEW_WIDTH_PX / DOUBLED, height: VIEW_HEIGHT_PX / DOUBLED});
        const [instance] = worldViewInstancesOf(device);
        expect([instance.rect, instance.clip]).toEqual([
            {left: 0, top: 0, right: FRAME_WIDTH_PX * DOUBLED, bottom: FRAME_HEIGHT_PX * DOUBLED},
            {left: 0, top: 0, right: VIEW_WIDTH_PX, bottom: VIEW_HEIGHT_PX},
        ]);
    });

    test("a view without a frame still shows its source its size, and copies and draws no frame", async () => {
        const source = new RecordingWorldViewSource();
        const {device} = await render(source);
        expect(source.shown).toEqual({width: VIEW_WIDTH_PX, height: VIEW_HEIGHT_PX});
        expect([device.queue.externalImageCopies.length, worldViewInstancesOf(device).length]).toEqual([NO_CALLS, NO_CALLS]);
    });

    test("hides its source and destroys its texture while it is not drawn, and shows it again once it is", async () => {
        const source = new RecordingWorldViewSource();
        source.present(bitmapFrame());
        const {world, device, sceneOrNone} = await render(source);
        const [texture] = device.textures.filter(candidate => candidate.descriptor.label === WORLD_VIEW_NAME);
        world.entityManager.setEnabledState(sceneOrNone!.panel, DISABLED);
        await settle(world, device);
        expect([source.shown, source.hides > NO_CALLS, texture.destroyed]).toEqual([undefined, true, true]);
        world.entityManager.setEnabledState(sceneOrNone!.panel, ENABLED);
        await settle(world, device);
        expect(source.shown).toEqual({width: VIEW_WIDTH_PX, height: VIEW_HEIGHT_PX});
        expect(worldViewInstancesOf(device).length).toBe(ONE_COPY);
    });
});
