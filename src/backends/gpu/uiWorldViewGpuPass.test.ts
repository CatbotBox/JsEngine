import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {createWorldViewScene, RecordingWorldViewSource} from "../../engine/testing/worldViewScene";
import type {ShownSize} from "../../engine/testing/worldViewScene";
import {World} from "../../engine/core/world";
import {Camera} from "../../engine/rendering/camera";
import {TextColor} from "../../engine/rendering/textColor";
import {UNSCALED_WORLD_VIEW, UiWorldView} from "../../engine/ui/node/uiWorldView";
import {MemoryPixelPresenter} from "../pixels/memoryPixelPresenter";
import {PixelFramebuffer} from "../pixels/pixelFramebuffer";
import {OPAQUE_ALPHA, TRANSPARENT_ALPHA} from "../pixels/pixelPacking";
import {PIXELS_UI_PASSES} from "../pixels/pixelsUiPasses";
import {installGpuBackend} from "./gpuBackend";
import {GpuCanvasPixelPresenter} from "./gpuCanvasPixelPresenter";
import {GpuDeviceResource} from "./gpuDeviceResource";
import {GpuFrame} from "./gpuFrame";
import {GPU_UI_WORLD_VIEW_PASSES} from "./gpuUiWorldViewPasses";
import {ConsoleRecorder} from "./testing/consoleRecorder";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice} from "./testing/fakeGpuDevice";
import type {FakeGpuTexture} from "./testing/fakeGpuDevice";
import {WORLD_VIEW_NAME, WORLD_VIEW_QUAD_VERTICES} from "./shaders/worldViewShader";

const FORMAT: GPUTextureFormat = "bgra8unorm";
const SIZE = {widthPx: 240, heightPx: 160};
const SETTLE_STEPS = 3;
const VIEW_UNITS: ShownSize = {width: 10, height: 4};
const VIEW_WIDTH_PX = 80, VIEW_HEIGHT_PX = 64;
const PANEL_UNITS: ShownSize = {width: 12, height: 6};
const FRAME_WIDTH_PX = 40, FRAME_HEIGHT_PX = 32;
const BITMAP_SCALE = 2;
const UNDERLAY_LABEL = "underlay";
const DOUBLED = 2;

const recorders: ConsoleRecorder[] = [];

afterEach(() => {
    for (const recorder of recorders.splice(0)) recorder.detach();
});

interface Rendered {
    readonly world: World;
    readonly device: FakeGpuDevice;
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

async function render(sourceOrNoView: RecordingWorldViewSource | undefined, pixelScale: number = UNSCALED_WORLD_VIEW): Promise<Rendered> {
    recorders.push(new ConsoleRecorder());
    const device = new FakeGpuDevice();
    const canvas = new FakeCanvas();
    const gpu = new GpuDeviceResource(device, new GpuFrame(device, new FakeCanvasContext(canvas, FORMAT), canvas, FORMAT));
    const world = new World({platform: new MemoryPlatform()});
    installGpuBackend(world, gpu, new GpuCanvasPixelPresenter(new MemoryPixelPresenter(SIZE), gpu, ignore), [...PIXELS_UI_PASSES, ...GPU_UI_WORLD_VIEW_PASSES]);
    world.entityManager.createEntity("camera", [new Camera()]);
    const scene = sourceOrNoView === undefined ? undefined : createWorldViewScene(world.entityManager, sourceOrNoView, VIEW_UNITS, PANEL_UNITS, TextColor.BLUE);
    if (scene !== undefined) world.entityManager.getComponent<UiWorldView>(scene.view, UiWorldView)!.pixelScale = pixelScale;
    for (let settled = 0; settled < SETTLE_STEPS; settled++) await step(world, device);
    return {world, device};
}

describe("UiWorldView on the gpu backend", () => {
    test("reports its size, punches its frame's rect out of the UI overlay and blits the bitmap there under the overlay", async () => {
        const source = new RecordingWorldViewSource();
        source.present(bitmapFrame());
        const {world, device} = await render(source);
        expect(source.shown).toEqual({width: VIEW_WIDTH_PX, height: VIEW_HEIGHT_PX});
        const overlay = world.resources.get(PixelFramebuffer);
        expect(overlay.alphaAt(FRAME_WIDTH_PX - 1, FRAME_HEIGHT_PX - 1)).toBe(TRANSPARENT_ALPHA);
        expect(overlay.alphaAt(FRAME_WIDTH_PX, 0)).toBe(OPAQUE_ALPHA);
        const underlays = device.submittedPasses.filter(pass => pass.descriptor.label === UNDERLAY_LABEL);
        expect(underlays.length).toBeGreaterThan(0);
        const last = underlays[underlays.length - 1];
        expect(last.callsOf("setScissorRect").map(call => call.args)).toEqual([[0, 0, FRAME_WIDTH_PX, FRAME_HEIGHT_PX]]);
        expect(last.callsOf("draw").map(call => call.args)).toEqual([[WORLD_VIEW_QUAD_VERTICES]]);
        expect(source.framesShown).toBe(underlays.length);
    });

    test("a pixel scale shows its source the view's size over the scale and blits the frame over that many times its pixels", async () => {
        const source = new RecordingWorldViewSource();
        source.present(bitmapFrame());
        const {world, device} = await render(source, DOUBLED);
        expect(source.shown).toEqual({width: VIEW_WIDTH_PX / DOUBLED, height: VIEW_HEIGHT_PX / DOUBLED});
        const overlay = world.resources.get(PixelFramebuffer);
        expect([overlay.alphaAt(FRAME_WIDTH_PX * DOUBLED - 1, 0), overlay.alphaAt(FRAME_WIDTH_PX * DOUBLED, 0)]).toEqual([TRANSPARENT_ALPHA, OPAQUE_ALPHA]);
        const underlays = device.submittedPasses.filter(pass => pass.descriptor.label === UNDERLAY_LABEL);
        expect(underlays[underlays.length - 1].callsOf("setScissorRect").map(call => call.args)).toEqual([[0, 0, FRAME_WIDTH_PX * DOUBLED, FRAME_HEIGHT_PX * DOUBLED]]);
    });

    test("uploads each bitmap once into a texture of the bitmap's size, and again only for a new frame", async () => {
        const source = new RecordingWorldViewSource();
        source.present(bitmapFrame());
        const {world, device} = await render(source);
        const copies = device.queue.externalImageCopies;
        expect(copies.length).toBe(1);
        const texture = copies[0].texture as FakeGpuTexture;
        expect(texture.descriptor.size).toEqual({width: FRAME_WIDTH_PX * BITMAP_SCALE, height: FRAME_HEIGHT_PX * BITMAP_SCALE});
        source.present(bitmapFrame());
        await step(world, device);
        expect(copies.length).toBe(2);
        expect(copies[1].texture).toBe(texture);
    });

    test("a world without world views creates no world view pipeline, and a view without a frame draws no underlay", async () => {
        const empty = await render(undefined);
        expect(empty.device.pipelines.some(pipeline => pipeline.label === WORLD_VIEW_NAME)).toBe(false);
        const source = new RecordingWorldViewSource();
        const {device} = await render(source);
        expect(source.shown).toEqual({width: VIEW_WIDTH_PX, height: VIEW_HEIGHT_PX});
        expect(device.submittedPasses.some(pass => pass.descriptor.label === UNDERLAY_LABEL)).toBe(false);
    });
});
