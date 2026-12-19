import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import {MemoryPlatform} from "../../../engine/testing/memoryPlatform";
import {createWorldViewScene, RecordingWorldViewSource} from "../../../engine/testing/worldViewScene";
import type {ShownSize} from "../../../engine/testing/worldViewScene";
import {World} from "../../../engine/core/world";
import type {Entity, EntityManager} from "../../../engine/core";
import {LaunchParameters} from "../../../engine/project/launchParameters";
import {Camera} from "../../../engine/rendering/camera";
import {FrameRedraw} from "../../../engine/rendering/frameRedraw";
import {RenderCameraOverride} from "../../../engine/rendering/renderCameraOverride";
import {BLACK_RGB, CHANNEL_MAX} from "../../../engine/rendering/packedRgb";
import {TextColor} from "../../../engine/rendering/textColor";
import {DEFAULT_TEXT_BACKGROUND_RGB, resolveTextColorRgb} from "../../../engine/rendering/textColorPalette";
import {Children} from "../../../engine/translation/children";
import {Parent} from "../../../engine/translation/parent";
import {UiBox} from "../../../engine/ui/node/uiBox";
import {UiDrawList} from "../../../engine/ui/node/uiDrawList";
import {UiLayout} from "../../../engine/ui/node/uiLayout";
import {UiSize} from "../../../engine/ui/node/uiSize";
import {UiText} from "../../../engine/ui/node/uiText";
import {SnappedUiRect} from "../../../engine/ui/node/uiSnapping";
import {MemoryPixelPresenter} from "../../pixels/memoryPixelPresenter";
import {PixelFramebuffer} from "../../pixels/pixelFramebuffer";
import {OPAQUE_ALPHA, TRANSPARENT_ALPHA} from "../../pixels/pixelPacking";
import {PIXELS_UI_PASSES} from "../../pixels/pixelsUiPasses";
import {installGpuBackend} from "../gpuBackend";
import {GpuCanvasPixelPresenter} from "../gpuCanvasPixelPresenter";
import {GpuDeviceResource} from "../gpuDeviceResource";
import {GpuFrame} from "../gpuFrame";
import {GPU_BUFFER_USAGE} from "../gpuTypes";
import {GPU_UI_WORLD_VIEW_PASSES} from "../gpuUiWorldViewPasses";
import {WORLD_VIEW_NAME} from "../shaders/worldViewShader";
import {ConsoleRecorder} from "../testing/consoleRecorder";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice} from "../testing/fakeGpuDevice";
import type {FakeGpuBuffer, FakeRenderPass} from "../testing/fakeGpuDevice";
import {UI_GPU_ALPHA_BLENDING, UI_GPU_BIND_GROUP, UI_GPU_DRAW_NAME, UI_GPU_QUAD_VERTICES} from "./shaders/uiGpuDrawShader";
import {UI_DRAW_LAUNCH_PARAMETER, UI_DRAW_ON_GPU} from "./uiGpuDrawParameter";
import {UiGpuDrawing} from "./uiGpuDrawing";
import {UiGpuInstanceBuilder} from "./uiGpuInstanceBuilder";
import {UI_GPU_FILL, UI_GPU_INSTANCE_BYTES, UI_GPU_INSTANCE_WORDS, uiGpuColorOf, UiGpuInstances} from "./uiGpuInstances";
import {UiGpuPassSystem} from "./uiGpuPassSystem";

const FORMAT: GPUTextureFormat = "bgra8unorm";
const SIZE = {widthPx: 240, heightPx: 160};
const SETTLE_STEPS = 3;
const PANEL_WIDTH_UNITS = 10;
const UNIT_HEIGHT_PX = 16;
const FILL_PROBE_PX = 1;
const TEXT_LEFT_PX = 8, TEXT_TOP_PX = UNIT_HEIGHT_PX, TEXT_RIGHT_PX = 48, TEXT_BOTTOM_PX = TEXT_TOP_PX + UNIT_HEIGHT_PX;
const VIEW_UNITS: ShownSize = {width: 10, height: 4};
const VIEW_PANEL_UNITS: ShownSize = {width: 12, height: 6};
const FRAME_WIDTH_PX = 40, FRAME_HEIGHT_PX = 32;
const UNDERLAY_LABEL = "underlay";
const OVERLAY_LABEL = "overlay";
const OTHER_UI_DRAW = "cpu";
const UNSCALED_CANVAS = 1;
const FIRST_INSTANCE = 0;
const FIRST_VERTEX = 0;
const INITIAL_CAPACITY_INSTANCES = 256;
const GROWN_CAPACITY_INSTANCES = 512;
const GROWN_COUNT = 300;
const SMALL_COUNT = 2;
const INSTANCE_SIDE_PX = 4;
const SQUARE_RADIUS_PX = 0;
const BLUE_RGB = resolveTextColorRgb(TextColor.BLUE, DEFAULT_TEXT_BACKGROUND_RGB);
const NO_LAUNCH_PARAMETERS = undefined;
const DRAWS_ON_GPU = new Map([[UI_DRAW_LAUNCH_PARAMETER, UI_DRAW_ON_GPU]]);
const DRAWS_OTHERWISE = new Map([[UI_DRAW_LAUNCH_PARAMETER, OTHER_UI_DRAW]]);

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

function nextTask(): Promise<void> {
    return new Promise(done => setTimeout(done, 0));
}

async function step(world: World, device: FakeGpuDevice): Promise<void> {
    world.step();
    device.queue.completeSubmittedWork();
    await nextTask();
}

function attach(entityManager: EntityManager, parent: Entity, children: readonly Entity[]): void {
    entityManager.addComponent(parent, new Children(...children));
    for (const child of children) entityManager.addComponent(child, new Parent(parent));
}

function startLayout(): UiLayout {
    const layout = new UiLayout();
    layout.align = "start";
    return layout;
}

function createPanel(entityManager: EntityManager): void {
    const root = entityManager.createEntity("root", [startLayout()]);
    const box = new UiBox();
    box.background = TextColor.BLUE;
    box.border = "single";
    box.borderColor = TextColor.BRIGHT_WHITE;
    const size = new UiSize();
    size.widthMode = "fixed";
    size.width = PANEL_WIDTH_UNITS;
    const panel = entityManager.createEntity("panel", [startLayout(), size, box]);
    const label = new UiText();
    label.text = "Hello";
    label.foreground = TextColor.YELLOW;
    attach(entityManager, root, [panel]);
    attach(entityManager, panel, [entityManager.createEntity("label", [label])]);
}

async function render(parametersOrNone: ReadonlyMap<string, string> | undefined, build: (entityManager: EntityManager) => void = createPanel): Promise<Rendered> {
    recorders.push(new ConsoleRecorder());
    const device = new FakeGpuDevice();
    const canvas = new FakeCanvas();
    const gpu = new GpuDeviceResource(device, new GpuFrame(device, new FakeCanvasContext(canvas, FORMAT), canvas, FORMAT));
    const world = new World({platform: new MemoryPlatform()});
    installGpuBackend(world, gpu, new GpuCanvasPixelPresenter(new MemoryPixelPresenter(SIZE), gpu, ignore), [...PIXELS_UI_PASSES, UiGpuPassSystem, ...GPU_UI_WORLD_VIEW_PASSES]);
    if (parametersOrNone !== undefined) world.resources.insert(new LaunchParameters(parametersOrNone));
    world.entityManager.createEntity("camera", [new Camera()]);
    build(world.entityManager);
    await settle(world, device);
    return {world, device};
}

async function settle(world: World, device: FakeGpuDevice): Promise<void> {
    for (let settled = 0; settled < SETTLE_STEPS; settled++) await step(world, device);
}

function uiDrawBuffers(device: FakeGpuDevice, usage: number): FakeGpuBuffer[] {
    return device.buffers.filter(buffer => buffer.descriptor.label === UI_GPU_DRAW_NAME && (buffer.descriptor.usage & usage) !== 0);
}

function uiDrawBindGroups(device: FakeGpuDevice): GPUBindGroupDescriptor[] {
    return device.bindGroups.filter(bindGroup => bindGroup.label === UI_GPU_DRAW_NAME);
}

function uiDrawPasses(device: FakeGpuDevice): FakeRenderPass[] {
    return device.submittedPasses.filter(pass => pass.descriptor.label === UNDERLAY_LABEL && pass.callsOf("setPipeline").some(call => labelOf(call.args[0]) === UI_GPU_DRAW_NAME));
}

function labelOf(descriptor: unknown): string | undefined {
    return (descriptor as GPUObjectDescriptorBase).label;
}

function fillPixelAlpha(world: World): number {
    return world.resources.get(PixelFramebuffer).alphaAt(FILL_PROBE_PX, FILL_PROBE_PX);
}

function opaqueTextPixels(world: World): number {
    const framebuffer = world.resources.get(PixelFramebuffer);
    let opaque = 0;
    for (let y = TEXT_TOP_PX; y < TEXT_BOTTOM_PX; y++) {
        for (let x = TEXT_LEFT_PX; x < TEXT_RIGHT_PX; x++) if (framebuffer.alphaAt(x, y) === OPAQUE_ALPHA) opaque++;
    }
    return opaque;
}

function builtFrom(world: World): UiGpuInstances {
    const framebuffer = world.resources.get(PixelFramebuffer);
    return new UiGpuInstanceBuilder().build(world.resources.get(UiDrawList), framebuffer.widthPx, framebuffer.heightPx, framebuffer.pixelsPerScreenUnitX);
}

function lastWriteTo(device: FakeGpuDevice, buffer: FakeGpuBuffer): number[] {
    const writes = device.queue.writesTo(buffer);
    return [...writes[writes.length - 1].data as Uint32Array];
}

function expectCpuDrawsEverything(rendered: Rendered): void {
    const {world, device} = rendered;
    expect(device.pipelines.some(pipeline => pipeline.label === UI_GPU_DRAW_NAME)).toBe(false);
    expect(uiDrawBuffers(device, GPU_BUFFER_USAGE.STORAGE | GPU_BUFFER_USAGE.UNIFORM)).toEqual([]);
    expect(device.submittedPasses.filter(pass => pass.descriptor.label === UNDERLAY_LABEL)).toEqual([]);
    expect(fillPixelAlpha(world)).toBe(OPAQUE_ALPHA);
    expect(world.resources.get(PixelFramebuffer).rgbAt(FILL_PROBE_PX, FILL_PROBE_PX)).toBe(BLUE_RGB);
}

describe("the gpu UI pass", () => {
    test("without the launch parameter it creates nothing and draws nothing, and the CPU pass draws the fills", async () => {
        expectCpuDrawsEverything(await render(NO_LAUNCH_PARAMETERS));
    });

    test("a uiDraw value other than gpu leaves the UI to the CPU pass", async () => {
        expectCpuDrawsEverything(await render(DRAWS_OTHERWISE));
    });

    test("with uiDraw=gpu the CPU pass leaves fills transparent but still draws text", async () => {
        const {world} = await render(DRAWS_ON_GPU);
        expect(fillPixelAlpha(world)).toBe(TRANSPARENT_ALPHA);
        expect(opaqueTextPixels(world)).toBeGreaterThan(0);
    });

    test("with uiDraw=gpu each frame draws the built instances in one instanced draw under the overlay, from one pipeline", async () => {
        const {world, device} = await render(DRAWS_ON_GPU);
        const pipelines = device.pipelines.filter(pipeline => pipeline.label === UI_GPU_DRAW_NAME);
        expect(pipelines.length).toBe(1);
        expect(pipelines[0].primitive?.topology).toBe("triangle-strip");
        expect([...pipelines[0].fragment!.targets].map(target => [target?.format, target?.blend])).toEqual([[FORMAT, UI_GPU_ALPHA_BLENDING]]);
        const passes = uiDrawPasses(device);
        expect(passes.length).toBe(SETTLE_STEPS);
        const instances = builtFrom(world);
        expect(instances.count).toBeGreaterThan(0);
        const last = passes[passes.length - 1];
        expect(last.callsOf("setBindGroup").map(call => call.args[0])).toEqual([UI_GPU_BIND_GROUP]);
        expect(last.callsOf("draw").map(call => call.args)).toEqual([[UI_GPU_QUAD_VERTICES, instances.count, FIRST_VERTEX, FIRST_INSTANCE]]);
        expect(last.ended).toBe(true);
        const [instanceBuffer] = uiDrawBuffers(device, GPU_BUFFER_USAGE.STORAGE);
        expect(lastWriteTo(device, instanceBuffer)).toEqual([...instances.words.slice(0, instances.count * UI_GPU_INSTANCE_WORDS)]);
        const [frameBuffer] = uiDrawBuffers(device, GPU_BUFFER_USAGE.UNIFORM);
        expect([...device.queue.writesTo(frameBuffer).at(-1)!.data as Float32Array]).toEqual([SIZE.widthPx, SIZE.heightPx, UNSCALED_CANVAS, UNSCALED_CANVAS]);
    });

    test("launch parameters that arrive after the first frames redraw the CPU pass in full without its fills", async () => {
        const {world, device} = await render(NO_LAUNCH_PARAMETERS);
        expect(fillPixelAlpha(world)).toBe(OPAQUE_ALPHA);
        world.resources.insert(new LaunchParameters(DRAWS_ON_GPU));
        await settle(world, device);
        expect(fillPixelAlpha(world)).toBe(TRANSPARENT_ALPHA);
        expect(uiDrawPasses(device).length).toBe(SETTLE_STEPS);
    });

    test("a render target with the UI turned off draws no UI on the gpu", async () => {
        const {world, device} = await render(DRAWS_ON_GPU, entityManager => {
            createPanel(entityManager);
            const camera = entityManager.createEntity("target", [new Camera()]);
            const override = new RenderCameraOverride(camera);
            override.uiEnabled = false;
            entityManager.world.resources.insert(override);
        });
        expect(uiDrawPasses(device)).toEqual([]);
        expect(fillPixelAlpha(world)).toBe(TRANSPARENT_ALPHA);
    });

    test("disabling the pass hands the fills back to the CPU pass in full", async () => {
        const {world, device} = await render(DRAWS_ON_GPU);
        const drawnBefore = uiDrawPasses(device).length;
        world.tryGetSystem(UiGpuPassSystem)!.enabled = false;
        await settle(world, device);
        expect(uiDrawPasses(device).length).toBe(drawnBefore);
        expect(fillPixelAlpha(world)).toBe(OPAQUE_ALPHA);
    });

    test("removing the pass destroys its buffers and hands the fills back to the CPU pass", async () => {
        const {world, device} = await render(DRAWS_ON_GPU);
        world.removeSystem(UiGpuPassSystem);
        world.resources.getOrCreate(FrameRedraw).request();
        await settle(world, device);
        expect(uiDrawBuffers(device, GPU_BUFFER_USAGE.STORAGE | GPU_BUFFER_USAGE.UNIFORM).every(buffer => buffer.destroyed)).toBe(true);
        expect(fillPixelAlpha(world)).toBe(OPAQUE_ALPHA);
    });

    test("the UI fills draw before the world views' blits and both before the overlay", async () => {
        const source = new RecordingWorldViewSource();
        source.present({bitmap: {width: FRAME_WIDTH_PX, height: FRAME_HEIGHT_PX}, widthPx: FRAME_WIDTH_PX, heightPx: FRAME_HEIGHT_PX});
        const {device} = await render(DRAWS_ON_GPU, entityManager => {
            createWorldViewScene(entityManager, source, VIEW_UNITS, VIEW_PANEL_UNITS, TextColor.BLUE);
        });
        const lastFrame = device.queue.submissions.at(-1)!.flatMap(buffer => [...buffer.passes]);
        const pipelineLabels = lastFrame.map(pass => pass.descriptor.label === OVERLAY_LABEL ? OVERLAY_LABEL : labelOf(pass.callsOf("setPipeline")[0]?.args[0]));
        expect(pipelineLabels).toEqual([UI_GPU_DRAW_NAME, WORLD_VIEW_NAME, OVERLAY_LABEL]);
    });
});

describe("UiGpuDrawing", () => {
    function filled(count: number): UiGpuInstances {
        const instances = new UiGpuInstances();
        const clip = new SnappedUiRect().set(0, 0, SIZE.widthPx, SIZE.heightPx);
        for (let index = 0; index < count; index++) {
            instances.pushFill(UI_GPU_FILL, index, index, index + INSTANCE_SIDE_PX, index + INSTANCE_SIDE_PX, clip, uiGpuColorOf(BLUE_RGB, CHANNEL_MAX), SQUARE_RADIUS_PX);
        }
        return instances;
    }

    test("grows its instance buffer with the instances, destroying the old one and binding the new one", () => {
        const device = new FakeGpuDevice();
        const canvas = new FakeCanvas();
        const frame = new GpuFrame(device, new FakeCanvasContext(canvas, FORMAT), canvas, FORMAT);
        const drawing = new UiGpuDrawing(device);
        const draw = (instances: UiGpuInstances): FakeRenderPass => {
            const pass = frame.beginUnderlay(BLACK_RGB, SIZE.widthPx, SIZE.heightPx);
            drawing.draw(pass, frame, instances, SIZE.widthPx, SIZE.heightPx);
            pass.end();
            return pass as unknown as FakeRenderPass;
        };
        draw(filled(SMALL_COUNT));
        draw(filled(SMALL_COUNT));
        const [first] = uiDrawBuffers(device, GPU_BUFFER_USAGE.STORAGE);
        expect(first.size).toBe(INITIAL_CAPACITY_INSTANCES * UI_GPU_INSTANCE_BYTES);
        expect(uiDrawBindGroups(device).length).toBe(1);
        const grown = draw(filled(GROWN_COUNT));
        const storage = uiDrawBuffers(device, GPU_BUFFER_USAGE.STORAGE);
        expect(storage.map(buffer => [buffer.size, buffer.destroyed])).toEqual([
            [INITIAL_CAPACITY_INSTANCES * UI_GPU_INSTANCE_BYTES, true],
            [GROWN_CAPACITY_INSTANCES * UI_GPU_INSTANCE_BYTES, false],
        ]);
        expect(uiDrawBindGroups(device).length).toBe(2);
        expect(grown.callsOf("setBindGroup").map(call => call.args[1])).toEqual([uiDrawBindGroups(device)[1]]);
        expect(device.queue.writesTo(storage[1])[0].data.byteLength).toBe(GROWN_COUNT * UI_GPU_INSTANCE_BYTES);
        expect(device.pipelines.filter(pipeline => pipeline.label === UI_GPU_DRAW_NAME).length).toBe(1);
        drawing.dispose();
        expect(uiDrawBuffers(device, GPU_BUFFER_USAGE.STORAGE | GPU_BUFFER_USAGE.UNIFORM).every(buffer => buffer.destroyed)).toBe(true);
    });
});
