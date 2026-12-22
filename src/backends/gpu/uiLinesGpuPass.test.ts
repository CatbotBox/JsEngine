import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {createLinesScene} from "../../engine/testing/uiLinesScene";
import {World} from "../../engine/core/world";
import {Camera} from "../../engine/rendering/camera";
import {TextColor} from "../../engine/rendering/textColor";
import {resolveTextColorRgb} from "../../engine/rendering/textColorPalette";
import {MemoryPixelPresenter} from "../pixels/memoryPixelPresenter";
import {PixelFramebuffer} from "../pixels/pixelFramebuffer";
import {TRANSPARENT_ALPHA} from "../pixels/pixelPacking";
import {PIXELS_UI_LINES_PASSES} from "../pixels/uiLinesPixelPassSystem";
import {installGpuBackend} from "./gpuBackend";
import {GpuCanvasPixelPresenter} from "./gpuCanvasPixelPresenter";
import {GpuDeviceResource} from "./gpuDeviceResource";
import {GpuFrame} from "./gpuFrame";
import {GPU_BUFFER_USAGE} from "./gpuTypes";
import {GPU_UI_PASSES} from "./ui/uiGpuPassSystem";
import {ConsoleRecorder} from "./testing/consoleRecorder";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice} from "./testing/fakeGpuDevice";
import {decodedRgbOf, decodeUiGpuInstance} from "./testing/uiGpuReferenceRaster";
import {UI_GPU_DRAW_NAME} from "./ui/shaders/uiGpuDrawShader";
import {UI_GPU_INSTANCE_WORDS, UI_GPU_LINE} from "./ui/uiGpuInstances";

const FORMAT: GPUTextureFormat = "bgra8unorm";
const SIZE = {widthPx: 240, heightPx: 160};
const SETTLE_STEPS = 3;
const LINES_UNITS = {width: 20, height: 6};
const UNIT_WIDTH_PX = 8, UNIT_HEIGHT_PX = 16;
const BACKGROUND_RGB = 0x000000;
const LINE_ROW = 2, LINE_FROM = 1, LINE_TO = 10, LINE_PROBE_COLUMN = 5;

const recorders: ConsoleRecorder[] = [];

afterEach(() => {
    for (const recorder of recorders.splice(0)) recorder.detach();
});

function ignore(): void {
}

describe("UiLines on the gpu backend", () => {
    test("are line instances of the gpu UI pass in the line's colour, and the overlay stays transparent where the line runs", async () => {
        recorders.push(new ConsoleRecorder());
        const device = new FakeGpuDevice();
        const canvas = new FakeCanvas();
        const gpu = new GpuDeviceResource(device, new GpuFrame(device, new FakeCanvasContext(canvas, FORMAT), canvas, FORMAT));
        const world = new World({platform: new MemoryPlatform()});
        installGpuBackend(world, gpu, new GpuCanvasPixelPresenter(new MemoryPixelPresenter(SIZE), gpu, ignore), [...GPU_UI_PASSES, ...PIXELS_UI_LINES_PASSES]);
        world.entityManager.createEntity("camera", [new Camera()]);
        createLinesScene(world.entityManager, LINES_UNITS, LINES_UNITS).line(LINE_FROM, LINE_ROW, LINE_TO, LINE_ROW, TextColor.RED);
        for (let step = 0; step < SETTLE_STEPS; step++) {
            world.step();
            device.queue.completeSubmittedWork();
            await new Promise(done => setTimeout(done, 0));
        }
        const [storage] = device.buffers.filter(buffer => buffer.descriptor.label === UI_GPU_DRAW_NAME && (buffer.descriptor.usage & GPU_BUFFER_USAGE.STORAGE) !== 0);
        const words = device.queue.writesTo(storage).at(-1)!.data as Uint32Array;
        const lines = Array.from({length: words.length / UI_GPU_INSTANCE_WORDS}, (_, index) => decodeUiGpuInstance(words, index)).filter(instance => instance.kind === UI_GPU_LINE);
        expect(lines.map(line => decodedRgbOf(line.color))).toEqual([resolveTextColorRgb(TextColor.RED, BACKGROUND_RGB)]);
        expect(world.resources.get(PixelFramebuffer).alphaAt(LINE_PROBE_COLUMN * UNIT_WIDTH_PX, LINE_ROW * UNIT_HEIGHT_PX)).toBe(TRANSPARENT_ALPHA);
    });
});
