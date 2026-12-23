import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import {finerSpriteImage} from "../../../engine/testing/finerSpriteImage";
import {MemoryPlatform} from "../../../engine/testing/memoryPlatform";
import {DebugWorld, World} from "../../../engine/core";
import type {Component} from "../../../engine/core";
import {Camera} from "../../../engine/rendering/camera";
import {FieldOfView} from "../../../engine/rendering/3d/fieldOfView";
import {RenderMesh} from "../../../engine/rendering/3d/renderMesh";
import {createUnitCubeMesh} from "../../../engine/rendering/3d/meshAssetType";
import {Sprite} from "../../../engine/rendering/2d/sprite";
import {SpriteImage} from "../../../engine/rendering/2d/spriteImage";
import {CHANNEL_MASK, CHANNEL_MAX, GREEN_SHIFT, RED_SHIFT} from "../../../engine/rendering/packedRgb";
import {LocalPosition, LocalToWorld} from "../../../engine/translation";
import {MemoryPixelPresenter} from "../../pixels/memoryPixelPresenter";
import {PixelPresenterResource} from "../../pixels/pixelPresenterResource";
import {PixelRenderSettings} from "../../pixels/pixelRenderSettings";
import {RGBA_BYTES_PER_PIXEL} from "../../pixels/pixelFrame";
import type {PixelFrame} from "../../pixels/pixelFrame";
import {SpritePixelPassSettings} from "../../pixels/2d/spritePixelPassSettings";
import {SpritePixelPassSystem} from "../../pixels/2d/spritePixelPassSystem";
import {GpuDeviceResource} from "../gpuDeviceResource";
import {DEPTH_FORMAT, GpuFrame, SPRITE_LAYER_LABEL} from "../gpuFrame";
import {GpuCanvasPixelPresenter} from "../gpuCanvasPixelPresenter";
import {GpuMeshPassSystem} from "../gpuMeshPassSystem";
import {GpuMeshPassSettings} from "../gpuMeshPassSettings";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice} from "../testing/fakeGpuDevice";
import type {FakeGpuTexture, FakeRenderPass} from "../testing/fakeGpuDevice";
import {ConsoleRecorder} from "../testing/consoleRecorder";
import {GpuSpritePassSystem} from "./gpuSpritePassSystem";
import {OWN_PAGE_LABEL, SHARED_PAGE_LABEL, SPRITE_ATLAS_PAGE_PX} from "./gpuSpriteAtlas";
import {
    ATLAS_HEIGHT,
    ATLAS_WIDTH,
    ATLAS_Y,
    COLOR_BLUE,
    COLOR_GREEN,
    COLOR_OPACITY,
    RECT_HEIGHT,
    RECT_WIDTH,
    RECT_Y,
    SPRITE_ATLAS_OFFSET,
    SPRITE_COLOR_OFFSET,
    SPRITE_DEPTH_OFFSET,
    SPRITE_INSTANCE_FLOATS,
    SPRITE_RECT_OFFSET,
} from "./gpuSpriteInstances";
import {
    SPRITE,
    SPRITE_DEPTH_EXTENT,
    SPRITE_FRAME_RENDER_SCALE_OFFSET,
    SPRITE_FRAME_SIZE_OFFSET,
    SPRITE_PAGE_BIND_GROUP,
    SPRITE_QUAD_VERTICES,
} from "./shaders/spriteShader";

const FORMAT: GPUTextureFormat = "bgra8unorm";
const OTHER_FORMAT: GPUTextureFormat = "rgba8unorm";
const SIZE = {widthPx: 64, heightPx: 48};
const BACKGROUND = 0x102030;
const SETTLE_STEPS = 2;
const WHITE = 0xFFFFFF;
const RED = 0xFF0000;
const GREEN = 0x00FF00;
const BLUE = 0x0000FF;
const PURPLE = 0x8040C0;
const UNIT_PX = 8;
const COLOR_TOLERANCE = 2;
const MAX_DEPTH_FADE = 20;
const HALF_OPACITY = 0.5;
const FAR_OFF_SCREEN = 100;
const BEYOND_DEPTH_EXTENT = SPRITE_DEPTH_EXTENT + 10;
const MANY_SPRITES = 70;
const FINE_PIXELS_PER_UNIT = 4;
const INITIAL_INSTANCE_CAPACITY = 64;
const KEEP_FRAMES = 2;
const DEVICE_RENDER_SCALE = 2;
const ALPHA_BYTE = 3;
const GREEN_BYTE = 1;
const BLUE_BYTE = 2;
const FLOAT_BYTES = Float32Array.BYTES_PER_ELEMENT;
const PIXEL_CENTRE = 0.5;
const OPAQUE = 1;
const DOUBLE = 2;
const WITHOUT_SETTINGS = false;
const WITH_SETTINGS = true;

function ignore(): void {
}

const recorders: ConsoleRecorder[] = [];

afterEach(() => {
    for (const recorder of recorders.splice(0)) recorder.detach();
});

interface GpuRig {
    readonly world: World;
    readonly device: FakeGpuDevice;
    readonly canvas: FakeCanvas;
    readonly errors: unknown[];
}

function gpuRig(entities: readonly Component[][], withSettings: boolean = WITH_SETTINGS, format: GPUTextureFormat = FORMAT): GpuRig {
    const world = new DebugWorld({platform: new MemoryPlatform()});
    const errors: unknown[] = [];
    world.onStopped.add(event => errors.push(event.error));
    const device = new FakeGpuDevice();
    const canvas = new FakeCanvas();
    const gpu = new GpuDeviceResource(device, new GpuFrame(device, new FakeCanvasContext(canvas, format), canvas, format));
    world.resources.insert(gpu);
    world.resources.insert(new PixelPresenterResource(new GpuCanvasPixelPresenter(new MemoryPixelPresenter(SIZE), gpu, ignore)));
    populate(world, entities, withSettings);
    world.getOrCreateSystem(GpuSpritePassSystem);
    return {world, device, canvas, errors};
}

function populate(world: World, entities: readonly Component[][], withSettings: boolean): void {
    const em = world.entityManager;
    em.createEntity("camera", [new Camera(), new LocalToWorld(), new LocalPosition()]);
    world.resources.insert(Object.assign(new PixelRenderSettings(), {backgroundColor: BACKGROUND}));
    if (withSettings) world.resources.insert(Object.assign(new SpritePixelPassSettings(), {maxDepthFade: MAX_DEPTH_FADE}));
    for (const components of entities) em.createEntity(undefined, components);
}

const nextTask = () => new Promise<void>(done => setTimeout(done, 0));

async function step({world, device}: GpuRig, times: number = SETTLE_STEPS): Promise<void> {
    for (let i = 0; i < times; i++) {
        world.step();
        device.queue.completeSubmittedWork();
        await nextTask();
    }
}

function cpuFrame(entities: readonly Component[][]): PixelFrame {
    const presenter = new MemoryPixelPresenter(SIZE);
    const world = new World({platform: new MemoryPlatform()});
    world.resources.insert(new PixelPresenterResource(presenter));
    populate(world, entities, WITH_SETTINGS);
    world.getOrCreateSystem(SpritePixelPassSystem);
    for (let i = 0; i < SETTLE_STEPS; i++) world.step();
    return presenter.lastFrame!;
}

function sprite(image: SpriteImage, x: number, y: number, z: number, tint: number = WHITE, opacity: number = OPAQUE): Component[] {
    const component = new Sprite(image, tint);
    component.opacity = opacity;
    return [component, new LocalToWorld(), new LocalPosition(x, y, z)];
}

function checker(): SpriteImage {
    return SpriteImage.fromPattern(["RGB", "BWR", "GBW"], {R: RED, G: GREEN, B: BLUE, W: WHITE});
}

function spritePasses(device: FakeGpuDevice): FakeRenderPass[] {
    return device.submittedPasses.filter(pass => pass.descriptor.label === SPRITE_LAYER_LABEL);
}

function lastSpritePass(device: FakeGpuDevice): FakeRenderPass | undefined {
    return spritePasses(device).at(-1);
}

function lastInstances(device: FakeGpuDevice): Float32Array {
    return device.queue.bufferWrites.filter(write => write.buffer.descriptor.label === "sprite instances").at(-1)!.data as Float32Array;
}

function lastUniforms(device: FakeGpuDevice): Float32Array {
    return device.queue.bufferWrites.filter(write => write.buffer.descriptor.label === "sprite frame uniforms").at(-1)!.data as Float32Array;
}

function drawsOf(pass: FakeRenderPass): unknown[][] {
    return pass.callsOf("draw").map(call => [...call.args]);
}

interface Instance {
    readonly rect: number[];
    readonly atlas: number[];
    readonly color: number[];
    readonly depth: number;
}

function instancesOf(data: Float32Array): Instance[] {
    const words = new Uint32Array(data.buffer, data.byteOffset, data.length);
    const instances: Instance[] = [];
    for (let base = 0; base < data.length; base += SPRITE_INSTANCE_FLOATS) {
        const rect = base + SPRITE_RECT_OFFSET, atlas = base + SPRITE_ATLAS_OFFSET, color = base + SPRITE_COLOR_OFFSET;
        instances.push({
            rect: [data[rect], data[rect + RECT_Y], data[rect + RECT_WIDTH], data[rect + RECT_HEIGHT]],
            atlas: [words[atlas], words[atlas + ATLAS_Y], words[atlas + ATLAS_WIDTH], words[atlas + ATLAS_HEIGHT]],
            color: [data[color], data[color + COLOR_GREEN], data[color + COLOR_BLUE], data[color + COLOR_OPACITY]],
            depth: data[base + SPRITE_DEPTH_OFFSET],
        });
    }
    return instances;
}

function pageTexels(device: FakeGpuDevice): Map<FakeGpuTexture, Uint8Array> {
    const pages = new Map<FakeGpuTexture, Uint8Array>();
    for (const write of device.queue.textureWrites) {
        const texture = write.texture;
        const label = texture.descriptor.label;
        if (label !== SHARED_PAGE_LABEL && label !== OWN_PAGE_LABEL) continue;
        const {width} = texture.descriptor.size as GPUExtent3DDict;
        const height = (texture.descriptor.size as GPUExtent3DDict).height!;
        let texels = pages.get(texture);
        if (texels === undefined) pages.set(texture, texels = new Uint8Array(width * height * RGBA_BYTES_PER_PIXEL));
        const origin = write.destination.origin as GPUOrigin3DDict;
        const {width: copyWidth, height: copyHeight} = write.size as GPUExtent3DDict;
        const source = write.data as Uint8Array;
        for (let row = 0; row < copyHeight!; row++) {
            const from = row * write.layout.bytesPerRow!;
            texels.set(source.subarray(from, from + copyWidth * RGBA_BYTES_PER_PIXEL), ((origin.y! + row) * width + origin.x!) * RGBA_BYTES_PER_PIXEL);
        }
    }
    return pages;
}

function channelsOf(rgb: number): number[] {
    return [(rgb >> RED_SHIFT) & CHANNEL_MASK, (rgb >> GREEN_SHIFT) & CHANNEL_MASK, rgb & CHANNEL_MASK].map(channel => channel / CHANNEL_MAX);
}

function emulateSpritePass(device: FakeGpuDevice): number[][] {
    const pass = lastSpritePass(device)!;
    const instances = instancesOf(lastInstances(device));
    const pages = pageTexels(device);
    const pixels = SIZE.widthPx * SIZE.heightPx;
    const colors = Array.from({length: pixels}, () => channelsOf(BACKGROUND));
    const depths = new Float32Array(pixels).fill(OPAQUE);
    for (const call of pass.calls) {
        if (call.method !== "draw") continue;
        const [, instanceCount, , firstInstance] = call.args as number[];
        const bindings = pass.calls.slice(0, pass.calls.indexOf(call)).filter(earlier => earlier.method === "setBindGroup" && earlier.args[0] === SPRITE_PAGE_BIND_GROUP);
        const view = (bindings.at(-1)!.args[1] as {entries: GPUBindGroupEntry[]}).entries[0].resource as unknown as {texture: FakeGpuTexture};
        const page = pages.get(view.texture)!;
        const pageWidth = (view.texture.descriptor.size as GPUExtent3DDict).width;
        for (let instance = firstInstance; instance < firstInstance + instanceCount; instance++) {
            const {rect: [x, y, w, h], atlas: [atlasX, atlasY, imageWidth, imageHeight], color, depth} = instances[instance];
            const ndcDepth = (Math.min(Math.max(depth, -SPRITE_DEPTH_EXTENT), SPRITE_DEPTH_EXTENT) + SPRITE_DEPTH_EXTENT) / (DOUBLE * SPRITE_DEPTH_EXTENT);
            for (let py = Math.max(0, y); py < Math.min(SIZE.heightPx, y + h); py++) {
                for (let px = Math.max(0, x); px < Math.min(SIZE.widthPx, x + w); px++) {
                    const fx = Math.floor(px + PIXEL_CENTRE), fy = Math.floor(py + PIXEL_CENTRE);
                    const texelX = Math.floor((fx - x) * imageWidth / w), texelY = Math.floor((fy - y) * imageHeight / h);
                    const t = ((atlasY + texelY) * pageWidth + atlasX + texelX) * RGBA_BYTES_PER_PIXEL;
                    const alpha = page[t + ALPHA_BYTE] / CHANNEL_MAX * color[COLOR_OPACITY];
                    if (alpha <= 0) continue;
                    const index = py * SIZE.widthPx + px;
                    if (!(ndcDepth <= depths[index])) continue;
                    depths[index] = ndcDepth;
                    const source = [page[t] / CHANNEL_MAX * color[0], page[t + GREEN_BYTE] / CHANNEL_MAX * color[COLOR_GREEN], page[t + BLUE_BYTE] / CHANNEL_MAX * color[COLOR_BLUE]];
                    colors[index] = colors[index].map((below, channel) => source[channel] * alpha + below * (1 - alpha));
                }
            }
        }
    }
    return colors.map(channels => channels.map(channel => Math.round(channel * CHANNEL_MAX)));
}

function rgbChannelsOf(frame: PixelFrame): number[][] {
    return Array.from({length: frame.widthPx * frame.heightPx}, (_, index) => {
        const i = index * RGBA_BYTES_PER_PIXEL;
        return [frame.rgba[i], frame.rgba[i + GREEN_BYTE], frame.rgba[i + BLUE_BYTE]];
    });
}

function largestDifference(a: number[][], b: number[][]): number {
    let largest = 0;
    a.forEach((channels, index) => channels.forEach((channel, c) => largest = Math.max(largest, Math.abs(channel - b[index][c]))));
    return largest;
}

describe("GpuSpritePassSystem", () => {
    test("draws nothing without a SpritePixelPassSettings resource", async () => {
        const rig = gpuRig([sprite(checker(), 0, 0, 0)], WITHOUT_SETTINGS);
        await step(rig);
        expect(rig.errors).toEqual([]);
        expect(spritePasses(rig.device)).toEqual([]);
        expect(rig.world.getOrCreateSystem(GpuSpritePassSystem).spritesDrawn).toBe(0);
    });

    test("the sprites match the CPU sprite pass pixel for pixel: scaling, tint, depth fade, opacity, depth order and ties going to the later sprite", async () => {
        const scene = [
            sprite(checker(), 0, 0, 0),
            sprite(SpriteImage.solid(2, 2, PURPLE), 1, 0, 5, WHITE, HALF_OPACITY),
            sprite(SpriteImage.solid(4, 1, GREEN), -1, 1, 0),
            sprite(SpriteImage.solid(3, 3, RED), 2, -1, -3, BLUE),
            sprite(checker(), -2, -1, 0, PURPLE, HALF_OPACITY),
            sprite(SpriteImage.solid(5, 2, WHITE), -3.3, 1.7, 12, GREEN),
        ];
        const rig = gpuRig(scene);
        await step(rig);
        expect(rig.errors).toEqual([]);
        const gpu = emulateSpritePass(rig.device);
        const cpu = rgbChannelsOf(cpuFrame(scene));
        expect(largestDifference(gpu, cpu) <= COLOR_TOLERANCE).toBe(true);
        expect(gpu.some(channels => channels.join() !== channelsOf(BACKGROUND).map(channel => Math.round(channel * CHANNEL_MAX)).join())).toBe(true);
    });

    test("an image with more pixels per unit covers the same pixels as the plain one", async () => {
        const rig = gpuRig([sprite(finerSpriteImage(checker(), FINE_PIXELS_PER_UNIT), 1, 0, 0)]);
        await step(rig);
        expect(rig.errors).toEqual([]);
        expect(largestDifference(emulateSpritePass(rig.device), rgbChannelsOf(cpuFrame([sprite(checker(), 1, 0, 0)])))).toBe(0);
    });

    test("snaps each sprite to whole framebuffer pixels the way the CPU pass does and passes depth, tint times depth fade and opacity per instance", async () => {
        const image = SpriteImage.solid(1, 2, WHITE);
        const rig = gpuRig([sprite(image, 2, 0, 0), sprite(image, 0.3, -0.6, MAX_DEPTH_FADE / 4, PURPLE, HALF_OPACITY)]);
        await step(rig);
        const [second, first] = instancesOf(lastInstances(rig.device));
        expect([first.rect, first.depth, first.color]).toEqual([[44, 16, UNIT_PX, 2 * UNIT_PX], 0, [1, 1, 1, 1]]);
        expect(second.rect).toEqual([30, 11, UNIT_PX, 2 * UNIT_PX]);
        expect(second.depth).toBeCloseTo(MAX_DEPTH_FADE / 4);
        const fade = 1 - 1 / 4;
        channelsOf(PURPLE).forEach((channel, index) => expect(second.color[index]).toBeCloseTo(channel * fade));
        expect(second.color[COLOR_OPACITY]).toBe(HALF_OPACITY);
        expect(first.atlas).toEqual(second.atlas);
        expect(first.atlas.slice(ATLAS_WIDTH)).toEqual([1, 2]);
        const uniforms = lastUniforms(rig.device);
        expect([...uniforms.slice(SPRITE_FRAME_SIZE_OFFSET, SPRITE_FRAME_SIZE_OFFSET + 2), ...uniforms.slice(SPRITE_FRAME_RENDER_SCALE_OFFSET, SPRITE_FRAME_RENDER_SCALE_OFFSET + 2)])
            .toEqual([SIZE.widthPx, SIZE.heightPx, 1, 1]);
    });

    test("culls sprites outside the view and the depth range, skips invisible ones, and counts what the CPU pass counts", async () => {
        const image = SpriteImage.solid(1, 1, WHITE);
        const rig = gpuRig([
            sprite(image, 0, 0, 0),
            sprite(image, FAR_OFF_SCREEN, 0, 0),
            sprite(image, 0, -FAR_OFF_SCREEN, 0),
            sprite(image, 0, 0, BEYOND_DEPTH_EXTENT),
            sprite(image, 0, 0, -BEYOND_DEPTH_EXTENT),
            sprite(image, 1, 0, 0, WHITE, 0),
            [new Sprite(), new LocalToWorld(), new LocalPosition()],
            sprite(image, 1, 1, 0),
        ]);
        await step(rig);
        const pass = rig.world.getOrCreateSystem(GpuSpritePassSystem);
        expect([pass.spritesDrawn, pass.drawCalls]).toEqual([3, 1]);
        expect(drawsOf(lastSpritePass(rig.device)!)).toEqual([[SPRITE_QUAD_VERTICES, 2, 0, 0]]);
        expect(lastInstances(rig.device).length).toBe(2 * SPRITE_INSTANCE_FLOATS);
    });

    test("keeps the CPU draw order and splits the instanced draw only where the atlas page changes", async () => {
        const small = SpriteImage.solid(1, 1, WHITE);
        const oversized = SpriteImage.solid(SPRITE_ATLAS_PAGE_PX + 1, 1, RED);
        const other = SpriteImage.solid(2, 1, GREEN);
        const rig = gpuRig([sprite(small, 0, 0, 0), sprite(oversized, 0, 1, 0), sprite(other, 1, 0, 0), sprite(small, 2, 0, 0)]);
        await step(rig);
        const pass = lastSpritePass(rig.device)!;
        expect(drawsOf(pass)).toEqual([[SPRITE_QUAD_VERTICES, 1, 0, 0], [SPRITE_QUAD_VERTICES, 1, 0, 1], [SPRITE_QUAD_VERTICES, 2, 0, 2]]);
        const pageBindings = pass.callsOf("setBindGroup").filter(call => call.args[0] === SPRITE_PAGE_BIND_GROUP).map(call => call.args[1]);
        expect([pageBindings[0] === pageBindings[2], pageBindings[0] === pageBindings[1]]).toEqual([true, false]);
        expect(instancesOf(lastInstances(rig.device)).map(instance => instance.atlas.slice(ATLAS_WIDTH))).toEqual([[1, 1], [SPRITE_ATLAS_PAGE_PX + 1, 1], [2, 1], [1, 1]]);
        expect(rig.world.getOrCreateSystem(GpuSpritePassSystem).drawCalls).toBe(3);
    });

    test("draws farther sprites first, so a translucent sprite shows what lies behind it whichever was made first", async () => {
        const glass = sprite(SpriteImage.solid(3, 3, RED), 0, 0, -1, WHITE, HALF_OPACITY), wall = sprite(SpriteImage.solid(3, 3, GREEN), 0, 0, 0);
        const frames: number[][][] = [];
        for (const entities of [[glass, wall], [wall, glass]]) {
            const rig = gpuRig(entities);
            await step(rig);
            expect(instancesOf(lastInstances(rig.device)).map(instance => instance.depth)).toEqual([0, -1]);
            frames.push(emulateSpritePass(rig.device));
        }
        expect(frames[0]).toEqual(frames[1]);
        expect(largestDifference(frames[0], rgbChannelsOf(cpuFrame([glass, wall]))) <= COLOR_TOLERANCE).toBe(true);
    });

    test("uploads each image once while it stays in use, evicts it after GpuMeshPassSettings.evictUnusedAfterFrames frames unused and destroys the page it leaves empty", async () => {
        const rig = gpuRig([]);
        const em = rig.world.entityManager;
        rig.world.resources.insert(Object.assign(new GpuMeshPassSettings(), {evictUnusedAfterFrames: KEEP_FRAMES}));
        const first = em.createEntity(undefined, sprite(SpriteImage.solid(1, 1, WHITE), 0, 0, 0));
        await step(rig, KEEP_FRAMES * DOUBLE);
        const sharedPageWrites = () => rig.device.queue.textureWrites.filter(write => write.texture.descriptor.label === SHARED_PAGE_LABEL);
        expect(sharedPageWrites().length).toBe(1);
        const sharedPage = sharedPageWrites()[0].texture;
        em.destroyEntity(first);
        em.createEntity(undefined, sprite(SpriteImage.solid(SPRITE_ATLAS_PAGE_PX + 1, 1, RED), 0, 0, 0));
        const pass = rig.world.getOrCreateSystem(GpuSpritePassSystem);
        await step(rig, KEEP_FRAMES);
        expect([sharedPage.destroyed, pass.atlas.imageCount]).toEqual([false, 2]);
        await step(rig);
        expect([sharedPage.destroyed, pass.atlas.imageCount, pass.atlas.pages.length]).toEqual([true, 1, 1]);
        expect(rig.device.liveTextures().filter(texture => texture.descriptor.label === OWN_PAGE_LABEL).length).toBe(1);
    });

    test("grows its instance buffer by doubling and writes only the used range each frame", async () => {
        const image = SpriteImage.solid(1, 1, WHITE);
        const rig = gpuRig(Array.from({length: MANY_SPRITES}, () => sprite(image, 0, 0, 0)));
        await step(rig);
        const buffers = rig.device.buffers.filter(buffer => buffer.descriptor.label === "sprite instances");
        expect(buffers.map(buffer => [buffer.size, buffer.destroyed])).toEqual([[INITIAL_INSTANCE_CAPACITY * DOUBLE * SPRITE_INSTANCE_FLOATS * FLOAT_BYTES, false]]);
        expect(lastInstances(rig.device).length).toBe(MANY_SPRITES * SPRITE_INSTANCE_FLOATS);
        expect(drawsOf(lastSpritePass(rig.device)!)).toEqual([[SPRITE_QUAD_VERTICES, MANY_SPRITES, 0, 0]]);
    });

    test("blends over the canvas and depth-tests nearer or later sprites in, with one pipeline per canvas format", async () => {
        for (const format of [FORMAT, OTHER_FORMAT]) {
            const rig = gpuRig([sprite(checker(), 0, 0, 0)], WITH_SETTINGS, format);
            await step(rig);
            const pipelines = rig.device.pipelines.filter(pipeline => pipeline.label?.startsWith(SPRITE.name));
            expect(pipelines.length).toBe(1);
            const [pipeline] = pipelines;
            expect(pipeline.label).toBe(`sprite|${format}`);
            const [target] = [...pipeline.fragment!.targets] as GPUColorTargetState[];
            expect([target.format, target.blend]).toEqual([format, {
                color: {srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha", operation: "add"},
                alpha: {srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add"},
            }]);
            expect(pipeline.depthStencil).toEqual({format: DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: "less-equal"});
            expect(pipeline.multisample).toBeUndefined();
            expect(lastSpritePass(rig.device)!.callsOf("setPipeline").map(call => call.args[0])).toEqual([pipeline]);
        }
    });

    test("draws after the mesh pass in the same frame, over the canvas the meshes drew, at the mesh pass's render scale", async () => {
        recorders.push(new ConsoleRecorder());
        const rig = gpuRig([sprite(checker(), 0, 0, 0)]);
        rig.world.resources.insert(Object.assign(new GpuMeshPassSettings(), {renderScale: DEVICE_RENDER_SCALE}));
        rig.world.entityManager.createEntity("cube", [new RenderMesh(createUnitCubeMesh()), new LocalToWorld(), new LocalPosition(0, 0, 4)]);
        rig.world.getOrCreateSystem(GpuMeshPassSystem);
        await step(rig);
        expect(rig.errors).toEqual([]);
        const submitted = rig.device.queue.submissions.at(-1)!.flatMap(buffer => [...buffer.passes]);
        expect(submitted.map(pass => pass.descriptor.label)).toEqual(["scene", SPRITE_LAYER_LABEL]);
        expect([...submitted[1].descriptor.colorAttachments][0]!.loadOp).toBe("load");
        expect([rig.canvas.width, rig.canvas.height]).toEqual([SIZE.widthPx * DEVICE_RENDER_SCALE, SIZE.heightPx * DEVICE_RENDER_SCALE]);
        const uniforms = lastUniforms(rig.device);
        expect([...uniforms.slice(SPRITE_FRAME_RENDER_SCALE_OFFSET, SPRITE_FRAME_RENDER_SCALE_OFFSET + 2)]).toEqual([DEVICE_RENDER_SCALE, DEVICE_RENDER_SCALE]);
    });

    test("forgets its counts on a walk it does not run in", async () => {
        const rig = gpuRig([]);
        const only = rig.world.entityManager.createEntity(undefined, sprite(checker(), 0, 0, 0));
        await step(rig);
        const pass = rig.world.getOrCreateSystem(GpuSpritePassSystem);
        expect([pass.spritesDrawn, pass.drawCalls]).toEqual([1, 1]);
        rig.world.entityManager.destroyEntity(only);
        await step(rig);
        expect([pass.spritesDrawn, pass.drawCalls]).toEqual([0, 0]);
    });

    test("draws on the GPU while enabled and releases its buffers and atlas when destroyed", async () => {
        const rig = gpuRig([sprite(checker(), 0, 0, 0)]);
        const pass = rig.world.getOrCreateSystem(GpuSpritePassSystem);
        expect(rig.world.renderers.count("gpu")).toBe(1);
        pass.enabled = false;
        expect(rig.world.renderers.count("gpu")).toBe(0);
        pass.enabled = true;
        await step(rig);
        rig.world.stop();
        expect(rig.device.buffers.filter(buffer => buffer.descriptor.label?.startsWith("sprite")).every(buffer => buffer.destroyed)).toBe(true);
        expect(rig.device.liveTextures().filter(texture => texture.descriptor.label === SHARED_PAGE_LABEL)).toEqual([]);
    });
});
