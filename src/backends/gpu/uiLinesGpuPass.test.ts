import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {createLinesScene} from "../../engine/testing/uiLinesScene";
import {World} from "../../engine/core/world";
import {Camera} from "../../engine/rendering/camera";
import {TextColor} from "../../engine/rendering/textColor";
import {resolveTextColorRgb} from "../../engine/rendering/textColorPalette";
import {MemoryPixelPresenter} from "../pixels/memoryPixelPresenter";
import {PixelFramebuffer} from "../pixels/pixelFramebuffer";
import {OPAQUE_ALPHA, TRANSPARENT_ALPHA} from "../pixels/pixelPacking";
import {PIXELS_UI_LINES_PASSES} from "../pixels/pixelsUiLinesPasses";
import {PIXELS_UI_PASSES} from "../pixels/pixelsUiPasses";
import {installGpuBackend} from "./gpuBackend";
import {GpuCanvasPixelPresenter} from "./gpuCanvasPixelPresenter";
import {GpuDeviceResource} from "./gpuDeviceResource";
import {GpuFrame} from "./gpuFrame";
import {ConsoleRecorder} from "./testing/consoleRecorder";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice} from "./testing/fakeGpuDevice";

const FORMAT: GPUTextureFormat = "bgra8unorm";
const SIZE = {widthPx: 240, heightPx: 160};
const SETTLE_STEPS = 3;
const LINES_UNITS = {width: 20, height: 6};
const UNIT_WIDTH_PX = 8, UNIT_HEIGHT_PX = 16;
const BACKGROUND_RGB = 0x000000;

const recorders: ConsoleRecorder[] = [];

afterEach(() => {
    for (const recorder of recorders.splice(0)) recorder.detach();
});

function ignore(): void {
}

describe("UiLines on the gpu backend", () => {
    test("draw into the UI overlay, opaque where the line runs and transparent around it", async () => {
        recorders.push(new ConsoleRecorder());
        const device = new FakeGpuDevice();
        const canvas = new FakeCanvas();
        const gpu = new GpuDeviceResource(device, new GpuFrame(device, new FakeCanvasContext(canvas, FORMAT), canvas, FORMAT));
        const world = new World({platform: new MemoryPlatform()});
        installGpuBackend(world, gpu, new GpuCanvasPixelPresenter(new MemoryPixelPresenter(SIZE), gpu, ignore), [...PIXELS_UI_PASSES, ...PIXELS_UI_LINES_PASSES]);
        world.entityManager.createEntity("camera", [new Camera()]);
        createLinesScene(world.entityManager, LINES_UNITS, LINES_UNITS).line(1, 2, 10, 2, TextColor.RED);
        for (let step = 0; step < SETTLE_STEPS; step++) {
            world.step();
            device.queue.completeSubmittedWork();
            await new Promise(done => setTimeout(done, 0));
        }
        const overlay = world.resources.get(PixelFramebuffer);
        const y = 2 * UNIT_HEIGHT_PX;
        expect([overlay.alphaAt(5 * UNIT_WIDTH_PX, y), overlay.rgbAt(5 * UNIT_WIDTH_PX, y)]).toEqual([OPAQUE_ALPHA, resolveTextColorRgb(TextColor.RED, BACKGROUND_RGB)]);
        expect(overlay.alphaAt(5 * UNIT_WIDTH_PX, y + 1)).toBe(TRANSPARENT_ALPHA);
    });
});
