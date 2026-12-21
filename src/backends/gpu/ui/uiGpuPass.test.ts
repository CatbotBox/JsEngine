import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import {MemoryPlatform} from "../../../engine/testing/memoryPlatform";
import {createWorldViewScene, RecordingWorldViewSource} from "../../../engine/testing/worldViewScene";
import type {ShownSize} from "../../../engine/testing/worldViewScene";
import {World} from "../../../engine/core/world";
import {createSystems} from "../../../engine/core/createSystems";
import {createLinesScene} from "../../../engine/testing/uiLinesScene";
import {SpriteImage} from "../../../engine/rendering/2d/spriteImage";
import {boxPaintOf, installUiBoxPaint} from "../../../engine/ui/boxPaint";
import {installUiCheckboxes} from "../../../engine/ui/checkbox";
import {UiButton} from "../../../engine/ui/controls/uiButton";
import {UI_BUTTON_SYSTEMS} from "../../../engine/ui/controls/uiButtonSystems";
import {UiButtonTheme} from "../../../engine/ui/controls/uiButtonTheme";
import {UiToggle} from "../../../engine/ui/controls/uiToggle";
import {UI_TOGGLE_SYSTEMS} from "../../../engine/ui/controls/uiToggleSystems";
import {UI_INPUT_SYSTEMS} from "../../../engine/ui/input/uiInputSystems";
import {UiImage} from "../../../engine/ui/node/uiImage";
import {UiOffset} from "../../../engine/ui/node/uiOffset";
import type {RenderPassCtor} from "../../../engine/rendering/renderPasses";
import type {Entity, EntityManager} from "../../../engine/core";
import {LaunchParameters} from "../../../engine/project/launchParameters";
import {Camera} from "../../../engine/rendering/camera";
import {FrameRedraw} from "../../../engine/rendering/frameRedraw";
import {RenderCameraOverride} from "../../../engine/rendering/renderCameraOverride";
import {BLACK_RGB, CHANNEL_MAX} from "../../../engine/rendering/packedRgb";
import {PixelFontGlyphSource} from "../../../engine/rendering/text/pixelFontGlyphSource";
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
import {RGBA_BYTES_PER_PIXEL} from "../../pixels/pixelFrame";
import {OPAQUE_ALPHA, TRANSPARENT_ALPHA} from "../../pixels/pixelPacking";
import {PIXELS_UI_LINES_PASSES} from "../../pixels/pixelsUiLinesPasses";
import {PIXELS_UI_PASSES} from "../../pixels/pixelsUiPasses";
import {PIXELS_UI_TOGGLE_PASSES} from "../../pixels/pixelsUiTogglePasses";
import {installGpuBackend} from "../gpuBackend";
import {GpuCanvasPixelPresenter} from "../gpuCanvasPixelPresenter";
import {GpuDeviceResource} from "../gpuDeviceResource";
import {GpuFrame, UI_PASS_LABEL} from "../gpuFrame";
import {GPU_BUFFER_USAGE, GPU_TEXTURE_USAGE} from "../gpuTypes";
import {GPU_UI_WORLD_VIEW_PASSES} from "../gpuUiWorldViewPasses";
import {repeatedFrameSkipping} from "../gpuRepeatedFrames";
import {WORLD_VIEW_NAME} from "../shaders/worldViewShader";
import {ConsoleRecorder} from "../testing/consoleRecorder";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice} from "../testing/fakeGpuDevice";
import type {FakeGpuBuffer, FakeGpuTexture, FakeGpuTextureView, FakeRenderPass} from "../testing/fakeGpuDevice";
import {
    UI_GPU_ALPHA_BLENDING,
    UI_GPU_BIND_GROUP,
    UI_GPU_DRAW_NAME,
    UI_GPU_GLYPH_ATLAS_BINDING,
    UI_GPU_QUAD_VERTICES,
    UI_GPU_TEXTURE_BIND_GROUP,
    UI_GPU_TEXTURE_NAME,
} from "./shaders/uiGpuDrawShader";
import {UI_GLYPH_ATLAS_FIRST_SIDE_PX, UI_GLYPH_PADDING_PX, UiGlyphAtlas} from "./uiGlyphAtlas";
import {UI_DRAW_LAUNCH_PARAMETER, UI_DRAW_ON_GPU} from "./uiGpuDrawParameter";
import {UI_GLYPH_ATLAS_FORMAT, UiGpuDrawing} from "./uiGpuDrawing";
import {UiGpuBatches} from "./uiGpuBatches";
import {UiGpuInstanceBuilder} from "./uiGpuInstanceBuilder";
import {
    UI_GPU_FILL,
    UI_GPU_GLYPH,
    UI_GPU_IMAGE,
    UI_GPU_INSTANCE_BYTES,
    UI_GPU_INSTANCE_WORDS,
    UI_GPU_KIND_AND_EDGES_WORD,
    UI_GPU_KIND_MASK,
    UI_GPU_LINE,
    uiGpuColorOf,
    UiGpuInstances,
} from "./uiGpuInstances";
import {UiGpuPassSystem} from "./uiGpuPassSystem";

const FORMAT: GPUTextureFormat = "bgra8unorm";
const SIZE = {widthPx: 240, heightPx: 160};
const SETTLE_STEPS = 3;
const PANEL_WIDTH_UNITS = 10;
const UNIT_WIDTH_PX = 8, UNIT_HEIGHT_PX = 16;
const FILL_PROBE_PX = 1;
const TEXT_LEFT_PX = 8, TEXT_TOP_PX = UNIT_HEIGHT_PX, TEXT_RIGHT_PX = 48, TEXT_BOTTOM_PX = TEXT_TOP_PX + UNIT_HEIGHT_PX;
const VIEW_UNITS: ShownSize = {width: 10, height: 4};
const VIEW_PANEL_UNITS: ShownSize = {width: 12, height: 6};
const FRAME_WIDTH_PX = 40, FRAME_HEIGHT_PX = 32;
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
const NO_PIXELS = 0;
const NO_WRITES = 0;
const NO_INSTANCES = 0;
const ONE_DRAW = 1;
const SMALL_ATLAS_SIDE_PX = 16, GROWN_ATLAS_SIDE_PX = 32;
const GLYPH_SIDE_PX = 4;
const GLYPHS_PAST_SMALL_ATLAS = 10;
const GLYPH_SET = {name: "glyphs"};
const GLYPH_SIZE_KEY = 1;
const LINES_UNITS: ShownSize = {width: 20, height: 4};
const LINE_ROW = 2, LINE_FROM = 1, LINE_TO = 10, LINE_PROBE_COLUMN = 5;
const BOX_PAINT = {x: 1, y: 5, width: 6, height: 2};
const IMAGE_AT = {x: 10, y: 5};
const IMAGE_SIDE_PX = 16;
const TOGGLE_AT = {x: 1, y: 8};
const TOGGLE_LABEL = "Log";
const FILL_RGB = 0x203040, IMAGE_RGB = 0x336699;
const CHECKBOX = "checkbox";
const CHECKED = true;
const MIXED_PASSES: readonly RenderPassCtor[] = [...PIXELS_UI_PASSES, ...PIXELS_UI_TOGGLE_PASSES, ...PIXELS_UI_LINES_PASSES, UiGpuPassSystem, ...GPU_UI_WORLD_VIEW_PASSES];
const TEXTURED_IMAGE_AND_CHECKBOX = 2;
const ONE_LINE = 1;
const FIRST_BATCH_INSTANCES = 3, SECOND_BATCH_INSTANCES = 2, THIRD_BATCH_INSTANCES = 1;
const IDLE_FRAMES = 10;
const NO_PRESENTS = 0, ONE_PRESENT = 1;
const ONE_DRAWN_FRAME = 1;
const NO_WAKES = 0;
const RESIZED = {widthPx: 200, heightPx: 120};
const NEXT_FRAME_WIDTH_PX = 48;
const CHANGED_LABEL = "Changed";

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

function releaseNothing(): void {
}

class RepeatingSurface extends MemoryPixelPresenter {
    public repeats = 0;

    public repeatPresentedFrame(): void {
        this.repeats++;
    }
}

interface KeptCanvasRig {
    readonly world: World;
    readonly device: FakeGpuDevice;
    readonly context: FakeCanvasContext;
    readonly surface: RepeatingSurface;
}

interface RepeatingRig extends KeptCanvasRig {
    readonly label: Entity;
}

async function renderSkippingRepeats(): Promise<RepeatingRig> {
    recorders.push(new ConsoleRecorder());
    const device = new FakeGpuDevice(), skipping = repeatedFrameSkipping(device);
    const canvas = new FakeCanvas(), context = new FakeCanvasContext(canvas, FORMAT);
    const gpu = new GpuDeviceResource(skipping.device, new GpuFrame(skipping.device, context, canvas, FORMAT, releaseNothing, skipping.frameRepeats()));
    const surface = new RepeatingSurface(SIZE);
    const world = new World({platform: new MemoryPlatform()});
    installGpuBackend(world, gpu, new GpuCanvasPixelPresenter(surface, gpu, ignore), [...PIXELS_UI_PASSES, UiGpuPassSystem]);
    world.resources.insert(new LaunchParameters(DRAWS_ON_GPU));
    world.entityManager.createEntity("camera", [new Camera()]);
    const label = createPanel(world.entityManager);
    await settle(world, device);
    return {world, device, context, surface, label};
}

async function renderOnKeptCanvas(build: (entityManager: EntityManager) => void): Promise<KeptCanvasRig> {
    recorders.push(new ConsoleRecorder());
    const device = new FakeGpuDevice();
    const canvas = new FakeCanvas(), context = new FakeCanvasContext(canvas, FORMAT);
    const gpu = new GpuDeviceResource(device, new GpuFrame(device, context, canvas, FORMAT));
    const surface = new RepeatingSurface(SIZE);
    const world = new World({platform: new MemoryPlatform()});
    installGpuBackend(world, gpu, new GpuCanvasPixelPresenter(surface, gpu, ignore), [...PIXELS_UI_PASSES, UiGpuPassSystem, ...GPU_UI_WORLD_VIEW_PASSES]);
    world.resources.insert(new LaunchParameters(DRAWS_ON_GPU));
    world.entityManager.createEntity("camera", [new Camera()]);
    build(world.entityManager);
    await settle(world, device);
    return {world, device, context, surface};
}

function countWakes(world: World): () => number {
    let wakes = NO_WAKES;
    world.wake = () => {
        wakes++;
    };
    return () => wakes;
}

async function presentsOver(rig: KeptCanvasRig, frames: number): Promise<number> {
    const before = rig.context.currentTextures.length;
    for (let frame = 0; frame < frames; frame++) await step(rig.world, rig.device);
    return rig.context.currentTextures.length - before;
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

function createPanel(entityManager: EntityManager): Entity {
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
    const labelEntity = entityManager.createEntity("label", [label]);
    attach(entityManager, panel, [labelEntity]);
    return labelEntity;
}

function offset(at: {readonly x: number, readonly y: number}): UiOffset {
    return Object.assign(new UiOffset(), at);
}

function createMixedScene(entityManager: EntityManager): void {
    const world = entityManager.world;
    installUiBoxPaint(world, []);
    createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_TOGGLE_SYSTEMS]);
    world.resources.insert(new UiButtonTheme());
    installUiCheckboxes(world);
    createLinesScene(entityManager, LINES_UNITS, LINES_UNITS).line(LINE_FROM, LINE_ROW, LINE_TO, LINE_ROW, TextColor.RED);
    const boxSize = Object.assign(new UiSize(), {widthMode: "fixed", width: BOX_PAINT.width, heightMode: "fixed", height: BOX_PAINT.height});
    entityManager.createEntity("box paint", [boxSize, offset(BOX_PAINT), boxPaintOf({fillColor: TextColor.packedRgb(FILL_RGB)})]);
    entityManager.createEntity("image", [Object.assign(new UiImage(), {image: SpriteImage.solid(IMAGE_SIDE_PX, IMAGE_SIDE_PX, IMAGE_RGB)}), offset(IMAGE_AT)]);
    const toggle = Object.assign(new UiToggle(), {on: CHECKED, look: CHECKBOX});
    entityManager.createEntity("toggle", [toggle, Object.assign(new UiButton(), {border: "none", paddingX: 0}), Object.assign(new UiText(), {text: TOGGLE_LABEL}), offset(TOGGLE_AT)]);
}

function opaqueOutsideLines(world: World): number {
    const framebuffer = world.resources.get(PixelFramebuffer);
    let opaque = 0;
    for (let y = 0; y < framebuffer.heightPx; y++) {
        for (let x = 0; x < framebuffer.widthPx; x++) {
            const insideLines = x < LINES_UNITS.width * UNIT_WIDTH_PX && y < LINES_UNITS.height * UNIT_HEIGHT_PX;
            if (!insideLines && framebuffer.alphaAt(x, y) !== TRANSPARENT_ALPHA) opaque++;
        }
    }
    return opaque;
}

function alphaAtUnit(world: World, at: {readonly x: number, readonly y: number}): number {
    return world.resources.get(PixelFramebuffer).alphaAt(at.x * UNIT_WIDTH_PX + FILL_PROBE_PX, at.y * UNIT_HEIGHT_PX + FILL_PROBE_PX);
}

function lineAlpha(world: World): number {
    return world.resources.get(PixelFramebuffer).alphaAt(LINE_PROBE_COLUMN * UNIT_WIDTH_PX, LINE_ROW * UNIT_HEIGHT_PX);
}

function uiTextureWrites(device: FakeGpuDevice): number {
    return device.queue.textureWrites.filter(write => write.texture.descriptor.label === UI_GPU_TEXTURE_NAME).length;
}

async function render(
    parametersOrNone: ReadonlyMap<string, string> | undefined, build: (entityManager: EntityManager) => void = createPanel,
    passes: readonly RenderPassCtor[] = [...PIXELS_UI_PASSES, UiGpuPassSystem, ...GPU_UI_WORLD_VIEW_PASSES],
): Promise<Rendered> {
    recorders.push(new ConsoleRecorder());
    const device = new FakeGpuDevice();
    const canvas = new FakeCanvas();
    const gpu = new GpuDeviceResource(device, new GpuFrame(device, new FakeCanvasContext(canvas, FORMAT), canvas, FORMAT));
    const world = new World({platform: new MemoryPlatform()});
    installGpuBackend(world, gpu, new GpuCanvasPixelPresenter(new MemoryPixelPresenter(SIZE), gpu, ignore), passes);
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
    return device.submittedPasses.filter(pass => pass.descriptor.label === UI_PASS_LABEL && pass.callsOf("setPipeline").some(call => labelOf(call.args[0]) === UI_GPU_DRAW_NAME));
}

function atlasTextures(device: FakeGpuDevice): FakeGpuTexture[] {
    return device.textures.filter(texture => texture.descriptor.label === UI_GPU_DRAW_NAME && texture.descriptor.format === UI_GLYPH_ATLAS_FORMAT);
}

function frameBindGroupsSetIn(pass: FakeRenderPass): unknown[] {
    return pass.callsOf("setBindGroup").filter(call => call.args[0] === UI_GPU_BIND_GROUP).map(call => call.args[1]);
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

function instancesOfKind(instances: UiGpuInstances, kind: number): number {
    let count = NO_INSTANCES;
    for (let index = 0; index < instances.count; index++) if ((instances.words[index * UI_GPU_INSTANCE_WORDS + UI_GPU_KIND_AND_EDGES_WORD] & UI_GPU_KIND_MASK) === kind) count++;
    return count;
}

function builtFrom(world: World): UiGpuInstances {
    const framebuffer = world.resources.get(PixelFramebuffer);
    return new UiGpuInstanceBuilder().build(world.resources.get(UiDrawList), framebuffer.widthPx, framebuffer.heightPx, framebuffer.pixelsPerScreenUnitX, new PixelFontGlyphSource());
}

function lastWriteTo(device: FakeGpuDevice, buffer: FakeGpuBuffer): number[] {
    const writes = device.queue.writesTo(buffer);
    return [...writes[writes.length - 1].data as Uint32Array];
}

function expectCpuDrawsEverything(rendered: Rendered): void {
    const {world, device} = rendered;
    expect(device.pipelines.some(pipeline => pipeline.label === UI_GPU_DRAW_NAME)).toBe(false);
    expect(uiDrawBuffers(device, GPU_BUFFER_USAGE.STORAGE | GPU_BUFFER_USAGE.UNIFORM)).toEqual([]);
    expect(device.submittedPasses.filter(pass => pass.descriptor.label === UI_PASS_LABEL)).toEqual([]);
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

    test("without the launch parameter the CPU pass draws the text", async () => {
        expect(opaqueTextPixels((await render(NO_LAUNCH_PARAMETERS)).world)).toBeGreaterThan(NO_PIXELS);
    });

    test("with uiDraw=gpu the CPU pass leaves fills and text transparent", async () => {
        const {world} = await render(DRAWS_ON_GPU);
        expect(fillPixelAlpha(world)).toBe(TRANSPARENT_ALPHA);
        expect(opaqueTextPixels(world)).toBe(NO_PIXELS);
    });

    test("with uiDraw=gpu the text's glyphs upload once into one r8 atlas bound beside the instances, and later frames upload none", async () => {
        const {world, device} = await render(DRAWS_ON_GPU);
        const [atlas] = atlasTextures(device);
        expect(atlasTextures(device).length).toBe(1);
        expect([atlas.descriptor.format, atlas.descriptor.size, atlas.descriptor.usage]).toEqual([
            UI_GLYPH_ATLAS_FORMAT, {width: UI_GLYPH_ATLAS_FIRST_SIDE_PX, height: UI_GLYPH_ATLAS_FIRST_SIDE_PX}, GPU_TEXTURE_USAGE.TEXTURE_BINDING | GPU_TEXTURE_USAGE.COPY_DST,
        ]);
        const [bindGroup] = uiDrawBindGroups(device);
        const atlasEntry = [...bindGroup.entries].find(entry => entry.binding === UI_GPU_GLYPH_ATLAS_BINDING);
        expect((atlasEntry?.resource as unknown as FakeGpuTextureView).texture).toBe(atlas);
        const writes = device.queue.textureWrites.filter(write => write.texture === atlas);
        expect(writes.length).toBeGreaterThan(NO_WRITES);
        expect(writes.every(write => write.layout.bytesPerRow === (write.size as GPUExtent3DDict).width)).toBe(true);
        const glyphs = instancesOfKind(builtFrom(world), UI_GPU_GLYPH);
        expect(glyphs).toBeGreaterThan(NO_INSTANCES);
        await settle(world, device);
        expect(device.queue.textureWrites.filter(write => write.texture === atlas).length).toBe(writes.length);
        const passes = uiDrawPasses(device);
        expect(passes.map(pass => pass.callsOf("draw").length)).toEqual(passes.map(() => ONE_DRAW));
        expect(uiDrawBindGroups(device).length).toBe(1);
    });

    test("with uiDraw=gpu a drawn frame draws the built instances in one instanced draw from one pipeline, and an unchanged frame draws nothing", async () => {
        const {world, device} = await render(DRAWS_ON_GPU);
        const pipelines = device.pipelines.filter(pipeline => pipeline.label === UI_GPU_DRAW_NAME);
        expect(pipelines.length).toBe(1);
        expect(pipelines[0].primitive?.topology).toBe("triangle-strip");
        expect([...pipelines[0].fragment!.targets].map(target => [target?.format, target?.blend])).toEqual([[FORMAT, UI_GPU_ALPHA_BLENDING]]);
        const passes = uiDrawPasses(device);
        const instances = builtFrom(world);
        expect(instances.count).toBeGreaterThan(0);
        const last = passes[passes.length - 1];
        expect(last.callsOf("setBindGroup").map(call => call.args[0])).toEqual([UI_GPU_BIND_GROUP, UI_GPU_TEXTURE_BIND_GROUP]);
        expect(last.callsOf("draw").map(call => call.args)).toEqual([[UI_GPU_QUAD_VERTICES, instances.count, FIRST_VERTEX, FIRST_INSTANCE]]);
        expect(last.ended).toBe(true);
        const [instanceBuffer] = uiDrawBuffers(device, GPU_BUFFER_USAGE.STORAGE);
        expect(lastWriteTo(device, instanceBuffer)).toEqual([...instances.words.slice(0, instances.count * UI_GPU_INSTANCE_WORDS)]);
        const [frameBuffer] = uiDrawBuffers(device, GPU_BUFFER_USAGE.UNIFORM);
        expect([...device.queue.writesTo(frameBuffer).at(-1)!.data as Float32Array]).toEqual([SIZE.widthPx, SIZE.heightPx, UNSCALED_CANVAS, UNSCALED_CANVAS]);
        await settle(world, device);
        expect(uiDrawPasses(device).length).toBe(passes.length);
    });

    test("launch parameters that arrive after the first frames redraw the CPU pass in full without its fills", async () => {
        const {world, device} = await render(NO_LAUNCH_PARAMETERS);
        expect(fillPixelAlpha(world)).toBe(OPAQUE_ALPHA);
        world.resources.insert(new LaunchParameters(DRAWS_ON_GPU));
        await settle(world, device);
        expect(fillPixelAlpha(world)).toBe(TRANSPARENT_ALPHA);
        expect(uiDrawPasses(device).length).toBe(ONE_DRAWN_FRAME);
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

    test("with uiDraw=gpu the world view is drawn in the UI pass with the fills, no world view blit is drawn, and the empty overlay is not drawn", async () => {
        const source = new RecordingWorldViewSource();
        source.present({bitmap: {width: FRAME_WIDTH_PX, height: FRAME_HEIGHT_PX}, widthPx: FRAME_WIDTH_PX, heightPx: FRAME_HEIGHT_PX});
        const {device} = await render(DRAWS_ON_GPU, entityManager => {
            createWorldViewScene(entityManager, source, VIEW_UNITS, VIEW_PANEL_UNITS, TextColor.BLUE);
        });
        const lastFrame = device.queue.submissions.at(-1)!.flatMap(buffer => [...buffer.passes]);
        const pipelineLabels = lastFrame.map(pass => pass.descriptor.label === OVERLAY_LABEL ? OVERLAY_LABEL : labelOf(pass.callsOf("setPipeline")[0]?.args[0]));
        expect(pipelineLabels).toEqual([UI_GPU_DRAW_NAME]);
        expect(device.pipelines.some(pipeline => pipeline.label === WORLD_VIEW_NAME)).toBe(false);
    });
});

describe("the gpu UI pass on a canvas that skips repeated frames", () => {
    test("an unchanged UI drawn over the overlay repeats the presented frame, and changed text presents one new frame and then repeats it", async () => {
        const rig = await renderSkippingRepeats();
        expect(uiDrawPasses(rig.device).length).toBeGreaterThan(NO_PRESENTS);
        const repeats = rig.surface.repeats;
        expect(await presentsOver(rig, IDLE_FRAMES)).toBe(NO_PRESENTS);
        expect(rig.surface.repeats - repeats).toBe(IDLE_FRAMES);
        rig.world.entityManager.setComponent(rig.label, Object.assign(new UiText(), {text: CHANGED_LABEL, foreground: TextColor.YELLOW}));
        expect(await presentsOver(rig, IDLE_FRAMES)).toBe(ONE_PRESENT);
        expect(uiDrawPasses(rig.device).at(-1)!.callsOf("draw").length).toBeGreaterThan(NO_PRESENTS);
    });
});

describe("the gpu UI pass on a canvas that keeps its presented frame", () => {
    test("an unchanged UI draws and presents nothing, repeats the presented frame and leaves the world asleep", async () => {
        const rig = await renderOnKeptCanvas(createPanel);
        const wakes = countWakes(rig.world), repeats = rig.surface.repeats, drawn = uiDrawPasses(rig.device).length;
        expect(await presentsOver(rig, IDLE_FRAMES)).toBe(NO_PRESENTS);
        expect([rig.surface.repeats - repeats, uiDrawPasses(rig.device).length - drawn, wakes()]).toEqual([IDLE_FRAMES, NO_PRESENTS, NO_WAKES]);
    });

    test("changed text draws and presents one new frame, and the frames after it repeat it", async () => {
        let label: Entity | undefined;
        const rig = await renderOnKeptCanvas(entityManager => {
            label = createPanel(entityManager);
        });
        rig.world.entityManager.setComponent(label!, Object.assign(new UiText(), {text: CHANGED_LABEL, foreground: TextColor.YELLOW}));
        const drawn = uiDrawPasses(rig.device).length;
        expect(await presentsOver(rig, IDLE_FRAMES)).toBe(ONE_PRESENT);
        expect(uiDrawPasses(rig.device).length - drawn).toBe(ONE_DRAWN_FRAME);
    });

    test("a world view's new frame is drawn and presented once, and shown to its source", async () => {
        const source = new RecordingWorldViewSource();
        source.present({bitmap: {width: FRAME_WIDTH_PX, height: FRAME_HEIGHT_PX}, widthPx: FRAME_WIDTH_PX, heightPx: FRAME_HEIGHT_PX});
        const rig = await renderOnKeptCanvas(entityManager => {
            createWorldViewScene(entityManager, source, VIEW_UNITS, VIEW_PANEL_UNITS, TextColor.BLUE);
        });
        expect(await presentsOver(rig, IDLE_FRAMES)).toBe(NO_PRESENTS);
        const shown = source.framesShown;
        source.present({bitmap: {width: NEXT_FRAME_WIDTH_PX, height: FRAME_HEIGHT_PX}, widthPx: NEXT_FRAME_WIDTH_PX, heightPx: FRAME_HEIGHT_PX});
        expect(await presentsOver(rig, IDLE_FRAMES)).toBe(ONE_PRESENT);
        expect(source.framesShown - shown).toBe(ONE_DRAWN_FRAME);
    });

    test("a resized canvas draws and presents one frame of its new size", async () => {
        const rig = await renderOnKeptCanvas(createPanel);
        rig.surface.resize(RESIZED.widthPx, RESIZED.heightPx);
        expect(await presentsOver(rig, IDLE_FRAMES)).toBe(ONE_PRESENT);
        const [frameBuffer] = uiDrawBuffers(rig.device, GPU_BUFFER_USAGE.UNIFORM);
        expect([...rig.device.queue.writesTo(frameBuffer).at(-1)!.data as Float32Array]).toEqual([RESIZED.widthPx, RESIZED.heightPx, UNSCALED_CANVAS, UNSCALED_CANVAS]);
    });
});

describe("the gpu UI pass with box paint, images and painters", () => {
    test("without the launch parameter the CPU pass draws the box paint, the image, the checkbox and the lines", async () => {
        const {world} = await render(NO_LAUNCH_PARAMETERS, createMixedScene, MIXED_PASSES);
        expect([alphaAtUnit(world, BOX_PAINT), alphaAtUnit(world, IMAGE_AT), lineAlpha(world)]).toEqual([OPAQUE_ALPHA, OPAQUE_ALPHA, OPAQUE_ALPHA]);
        expect(opaqueOutsideLines(world)).toBeGreaterThan(NO_PIXELS);
    });

    test("with uiDraw=gpu the CPU pass leaves everything transparent, the lines too, and the gpu UI pass claims every painter and draws the line", async () => {
        const {world} = await render(DRAWS_ON_GPU, createMixedScene, MIXED_PASSES);
        expect([alphaAtUnit(world, BOX_PAINT), alphaAtUnit(world, IMAGE_AT), lineAlpha(world)]).toEqual([TRANSPARENT_ALPHA, TRANSPARENT_ALPHA, TRANSPARENT_ALPHA]);
        expect(opaqueOutsideLines(world)).toBe(NO_PIXELS);
        const pass = world.tryGetSystem(UiGpuPassSystem)!, list = world.resources.get(UiDrawList);
        const painters = list.painters.filter(painter => painter !== undefined);
        expect(painters.map(painter => pass.claimsPainter(painter))).toEqual([true, true, true]);
        expect(instancesOfKind(builtFrom(world), UI_GPU_LINE)).toBe(ONE_LINE);
    });

    test("with uiDraw=gpu the image and the checkbox are textured instances, each batch drawn from its first instance with its texture bound, and steady frames upload no texture", async () => {
        const {world, device} = await render(DRAWS_ON_GPU, createMixedScene, MIXED_PASSES);
        const instances = builtFrom(world);
        let textured = 0;
        for (let index = 0; index < instances.count; index++) if ((instances.words[index * UI_GPU_INSTANCE_WORDS + UI_GPU_KIND_AND_EDGES_WORD] & UI_GPU_KIND_MASK) === UI_GPU_IMAGE) textured++;
        expect(textured).toBe(TEXTURED_IMAGE_AND_CHECKBOX);
        const last = uiDrawPasses(device).at(-1)!;
        const draws = last.callsOf("draw").map(call => call.args);
        expect(draws.reduce((count, args) => count + (args[1] as number), NO_INSTANCES)).toBe(instances.count);
        expect(draws.map(args => args[3])).toEqual(draws.map((_, index) => index === 0 ? FIRST_INSTANCE : (draws[index - 1][3] as number) + (draws[index - 1][1] as number)));
        expect(last.callsOf("setBindGroup").filter(call => call.args[0] === UI_GPU_TEXTURE_BIND_GROUP).length).toBe(draws.length);
        const uploads = uiTextureWrites(device);
        expect(uploads).toBe(TEXTURED_IMAGE_AND_CHECKBOX);
        await settle(world, device);
        expect(uiTextureWrites(device)).toBe(uploads);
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

    interface Drawn {
        readonly device: FakeGpuDevice;
        readonly drawing: UiGpuDrawing;
        draw(instances: UiGpuInstances, atlas?: UiGlyphAtlas, batches?: UiGpuBatches): FakeRenderPass;
    }

    function drawn(): Drawn {
        const device = new FakeGpuDevice();
        const canvas = new FakeCanvas();
        const frame = new GpuFrame(device, new FakeCanvasContext(canvas, FORMAT), canvas, FORMAT);
        const drawing = new UiGpuDrawing(device), unusedAtlas = new UiGlyphAtlas();
        const draw = (instances: UiGpuInstances, atlas: UiGlyphAtlas = unusedAtlas, batches: UiGpuBatches = new UiGpuBatches()): FakeRenderPass => {
            const pass = frame.beginUnderlay(BLACK_RGB, SIZE.widthPx, SIZE.heightPx);
            drawing.draw(pass, frame, instances, batches, atlas, SIZE.widthPx, SIZE.heightPx);
            pass.end();
            return pass as unknown as FakeRenderPass;
        };
        return {device, drawing, draw};
    }

    function addGlyphs(atlas: UiGlyphAtlas, count: number): void {
        const table = atlas.tableOf(GLYPH_SET, GLYPH_SIZE_KEY);
        for (let index = 0; index < count; index++) atlas.add(table, index, new Uint8Array(GLYPH_SIDE_PX * GLYPH_SIDE_PX).fill(CHANNEL_MAX), GLYPH_SIDE_PX, GLYPH_SIDE_PX);
    }

    test("grows its instance buffer with the instances, destroying the old one and binding the new one", () => {
        const {device, drawing, draw} = drawn();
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
        expect(frameBindGroupsSetIn(grown)).toEqual([uiDrawBindGroups(device)[1]]);
        expect(device.queue.writesTo(storage[1])[0].data.byteLength).toBe(GROWN_COUNT * UI_GPU_INSTANCE_BYTES);
        expect(device.pipelines.filter(pipeline => pipeline.label === UI_GPU_DRAW_NAME).length).toBe(1);
        drawing.dispose();
        expect(uiDrawBuffers(device, GPU_BUFFER_USAGE.STORAGE | GPU_BUFFER_USAGE.UNIFORM).every(buffer => buffer.destroyed)).toBe(true);
        expect(atlasTextures(device).every(texture => texture.destroyed)).toBe(true);
    });

    test("an atlas that grew gets a new texture of its new side, every live glyph uploaded into it and a new bind group, the old texture destroyed", () => {
        const {device, draw} = drawn();
        const atlas = new UiGlyphAtlas(SMALL_ATLAS_SIDE_PX, GROWN_ATLAS_SIDE_PX);
        addGlyphs(atlas, SMALL_COUNT);
        draw(filled(SMALL_COUNT), atlas);
        const [small] = atlasTextures(device);
        const smallWrites = device.queue.textureWrites.filter(write => write.texture === small).length;
        expect([small.descriptor.size, smallWrites]).toEqual([{width: SMALL_ATLAS_SIDE_PX, height: SMALL_ATLAS_SIDE_PX}, ONE_DRAW]);
        addGlyphs(atlas, GLYPHS_PAST_SMALL_ATLAS);
        expect(atlas.sidePx).toBe(GROWN_ATLAS_SIDE_PX);
        const grownPass = draw(filled(SMALL_COUNT), atlas);
        const [, grown] = atlasTextures(device);
        expect([small.destroyed, grown.descriptor.size]).toEqual([true, {width: GROWN_ATLAS_SIDE_PX, height: GROWN_ATLAS_SIDE_PX}]);
        const grownBytes = device.queue.textureWrites.filter(write => write.texture === grown).reduce((bytes, write) => bytes + write.data.byteLength, NO_WRITES);
        expect(grownBytes).toBe(atlas.uploadedBytes - (GLYPH_SIDE_PX + UI_GLYPH_PADDING_PX) * (GLYPH_SIDE_PX + UI_GLYPH_PADDING_PX) * SMALL_COUNT);
        expect(atlas.glyphCount).toBe(SMALL_COUNT + GLYPHS_PAST_SMALL_ATLAS);
        expect(frameBindGroupsSetIn(grownPass)).toEqual([uiDrawBindGroups(device).at(-1)]);
        expect(uiDrawBindGroups(device).length).toBe(2);
        draw(filled(SMALL_COUNT), atlas);
        expect(device.queue.textureWrites.filter(write => write.texture === grown).reduce((bytes, write) => bytes + write.data.byteLength, NO_WRITES)).toBe(grownBytes);
    });

    test("draws each batch from its first instance, setting the texture group only when the batch's texture changes", () => {
        const {device, draw} = drawn();
        const instances = filled(FIRST_BATCH_INSTANCES + SECOND_BATCH_INSTANCES + THIRD_BATCH_INSTANCES), batches = new UiGpuBatches();
        const image = {sizeX: INSTANCE_SIDE_PX, sizeY: INSTANCE_SIDE_PX, rgba: new Uint8Array(INSTANCE_SIDE_PX * INSTANCE_SIDE_PX * RGBA_BYTES_PER_PIXEL)};
        const other = {...image, rgba: image.rgba.slice()};
        batches.bind(image, FIRST_INSTANCE);
        batches.bind(other, FIRST_BATCH_INSTANCES);
        batches.bind(image, FIRST_BATCH_INSTANCES + SECOND_BATCH_INSTANCES);
        const pass = draw(instances, undefined, batches);
        expect(pass.callsOf("draw").map(call => call.args)).toEqual([
            [UI_GPU_QUAD_VERTICES, FIRST_BATCH_INSTANCES, FIRST_VERTEX, FIRST_INSTANCE],
            [UI_GPU_QUAD_VERTICES, SECOND_BATCH_INSTANCES, FIRST_VERTEX, FIRST_BATCH_INSTANCES],
            [UI_GPU_QUAD_VERTICES, THIRD_BATCH_INSTANCES, FIRST_VERTEX, FIRST_BATCH_INSTANCES + SECOND_BATCH_INSTANCES],
        ]);
        const textureGroups = pass.callsOf("setBindGroup").filter(call => call.args[0] === UI_GPU_TEXTURE_BIND_GROUP).map(call => call.args[1]);
        expect([textureGroups.length, textureGroups[0] === textureGroups[2], textureGroups[0] === textureGroups[1]]).toEqual([3, true, false]);
        expect(device.textures.filter(texture => texture.descriptor.label === UI_GPU_TEXTURE_NAME).length).toBe(2);
        const sameTexture = new UiGpuBatches();
        sameTexture.bind(image, FIRST_INSTANCE);
        const single = draw(instances, undefined, sameTexture);
        expect([single.callsOf("draw").length, single.callsOf("setBindGroup").filter(call => call.args[0] === UI_GPU_TEXTURE_BIND_GROUP).length]).toEqual([ONE_DRAW, ONE_DRAW]);
    });
});
