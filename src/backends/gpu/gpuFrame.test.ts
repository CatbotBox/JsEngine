import {describe, expect, test} from "../../engine/testing/harness";
import {RGBA_BYTES_PER_PIXEL} from "../pixels/pixelFrame";
import type {PixelFrame} from "../pixels/pixelFrame";
import {MemoryPixelPresenter} from "../pixels/memoryPixelPresenter";
import {
    clearColorOf, COMPOSE_WITHOUT_HDR_SCENE, DEPTH_FORMAT, GpuFrame, OVERLAY_PASS_LABEL, SPRITE_LAYER_DEPTH_LABEL, SPRITE_LAYER_FAR_DEPTH, SPRITE_LAYER_LABEL, UI_PASS_LABEL,
} from "./gpuFrame";
import type {GpuFrameUi} from "./gpuFrame";
import {linearClearColorOf} from "./gpuColorSpace";
import {HDR_SCENE_FORMAT} from "./gpuSceneOutput";
import {BLOOM_LEVEL_LABEL, bloomLevelPx, HDR_SCENE_LABEL} from "./gpuHdrTargets";
import type {GpuHdrSceneComposer, GpuHdrTargets} from "./gpuHdrTargets";
import {GPU_TEXTURE_USAGE} from "./gpuTypes";
import {GpuDeviceResource} from "./gpuDeviceResource";
import {GpuCanvasPixelPresenter, MAX_GPU_FRAMES_IN_FLIGHT} from "./gpuCanvasPixelPresenter";
import {MIN_RENDER_SCALE, MULTISAMPLE_COUNT, SINGLE_SAMPLE_COUNT} from "./gpuMeshPassSettings";
import {OVERLAY_TEXTURE_FORMAT} from "./gpuOverlayPass";
import {FULL_SCREEN_TRIANGLE_VERTICES, OVERLAY} from "./shaders/overlayShader";
import {PixelFramebuffer} from "../pixels/pixelFramebuffer";
import {OPAQUE_ALPHA, TRANSPARENT_ALPHA} from "../pixels/pixelPacking";
import {DRAWN_TILE_SIZE_PX} from "../pixels/pixelDrawnTiles";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice, FakeGpuTexture} from "./testing/fakeGpuDevice";
import type {FakeGpuTextureView, FakeRenderPass} from "./testing/fakeGpuDevice";

const FORMAT: GPUTextureFormat = "bgra8unorm";
const WIDTH = 64, HEIGHT = 32;
const RESIZED_WIDTH = 128, RESIZED_HEIGHT = 48;
const BACKGROUND = 0x102030;
const BLACK_RGB = 0;
const UNIT_X = 8, UNIT_Y = 16;
const UNSCALED = MIN_RENDER_SCALE;
const DEVICE_RENDER_SCALE = 2;
const BLOOM_LEVELS = 3;
const FEWER_BLOOM_LEVELS = 2;
const NO_BLOOM = 0;
const TINY_WIDTH = 4, TINY_HEIGHT = 2;
const LEVELS_FITTING_TINY = 1;
const MANY_BLOOM_LEVELS = 6;
const COMPOSED_PASS_LABEL = "composed";
const SCENE_PASS_LABEL = "scene";
const UI_VERTICES = 4;
const NOTHING_DRAWN = 0, ONE_TILE_DRAWN = 1;
const NO_DRAWS = 0, ONE_DRAW = 1;

interface Composition {
    readonly targets: GpuHdrTargets;
    readonly canvasView: GPUTextureView;
    readonly canvasFormat: GPUTextureFormat;
}

class RecordingComposer implements GpuHdrSceneComposer {
    public readonly compositions: Composition[] = [];

    public compose(encoder: GPUCommandEncoder, targets: GpuHdrTargets, canvasView: GPUTextureView, canvasFormat: GPUTextureFormat): void {
        this.compositions.push({targets, canvasView, canvasFormat});
        encoder.beginRenderPass({label: COMPOSED_PASS_LABEL, colorAttachments: [{view: canvasView, loadOp: "clear", storeOp: "store"}]}).end();
    }
}

interface EncodedUi {
    readonly pass: FakeRenderPass;
    readonly canvasWidthPx: number;
    readonly canvasHeightPx: number;
}

class RecordingUi implements GpuFrameUi {
    public readonly encoded: EncodedUi[] = [];

    public encodeUi(pass: GPURenderPassEncoder, frame: GpuFrame): void {
        this.encoded.push({pass: pass as unknown as FakeRenderPass, canvasWidthPx: frame.canvasWidthPx, canvasHeightPx: frame.canvasHeightPx});
        pass.draw(UI_VERTICES);
    }
}

function hdrFrame(frame: GpuFrame, composer: GpuHdrSceneComposer, widthPx: number = WIDTH, heightPx: number = HEIGHT, bloomLevels: number = BLOOM_LEVELS): void {
    frame.beginHdrScene(BACKGROUND, MULTISAMPLE_COUNT, widthPx, heightPx, UNSCALED, bloomLevels).end();
    frame.composeHdrScene(composer);
    frame.finish(pixelFrame(widthPx, heightPx));
}

function hdrTextures(device: FakeGpuDevice): FakeGpuTexture[] {
    return device.textures.filter(texture => texture.descriptor.label === HDR_SCENE_LABEL || texture.descriptor.label === BLOOM_LEVEL_LABEL);
}

function liveHdrSizes(device: FakeGpuDevice): GPUExtent3D[] {
    return hdrTextures(device).filter(texture => !texture.destroyed).map(texture => texture.descriptor.size);
}

function chainSizes(widthPx: number, heightPx: number, levels: number): GPUExtent3D[] {
    return [{width: widthPx, height: heightPx}, ...Array.from({length: levels}, (_, level) => ({width: bloomLevelPx(widthPx, level), height: bloomLevelPx(heightPx, level)}))];
}

interface Rig {
    readonly device: FakeGpuDevice;
    readonly canvas: FakeCanvas;
    readonly context: FakeCanvasContext;
    readonly frame: GpuFrame;
}

function rig(): Rig {
    const device = new FakeGpuDevice();
    const canvas = new FakeCanvas();
    const context = new FakeCanvasContext(canvas, FORMAT);
    return {device, canvas, context, frame: new GpuFrame(device, context, canvas, FORMAT)};
}

function pixelFrame(widthPx: number = WIDTH, heightPx: number = HEIGHT): PixelFrame {
    return {widthPx, heightPx, rgba: new Uint8ClampedArray(widthPx * heightPx * RGBA_BYTES_PER_PIXEL), pixelsPerScreenUnitX: UNIT_X, pixelsPerScreenUnitY: UNIT_Y};
}

function framebufferFrame(drawnTiles: number, backgroundAlpha: number = TRANSPARENT_ALPHA): PixelFrame {
    const framebuffer = new PixelFramebuffer();
    framebuffer.beginFrame({widthPx: WIDTH, heightPx: HEIGHT}, BACKGROUND, UNIT_X, backgroundAlpha);
    for (let tile = 0; tile < drawnTiles; tile++) framebuffer.markDrawn(tile * DRAWN_TILE_SIZE_PX, 0, (tile + 1) * DRAWN_TILE_SIZE_PX, DRAWN_TILE_SIZE_PX);
    return framebuffer.toPixelFrame();
}

function textureOf(view: GPUTexture | GPUTextureView | undefined): FakeGpuTexture | undefined {
    return (view as unknown as FakeGpuTextureView | undefined)?.texture;
}

function colorAttachment(pass: FakeRenderPass): GPURenderPassColorAttachment {
    return [...pass.descriptor.colorAttachments][0]!;
}

function overlayPipelineLabel(device: FakeGpuDevice, pass: FakeRenderPass): string | undefined {
    const pipeline = pass.callsOf("setPipeline")[0]?.args[0] as GPURenderPipelineDescriptor | undefined;
    return device.pipelines.includes(pipeline!) ? pipeline!.label : undefined;
}

const nextTask = () => new Promise<void>(done => setTimeout(done, 0));

describe("GpuFrame", () => {
    test("finishing a frame without a scene clears the canvas to black, blends the 2D overlay over it and submits once", () => {
        const {device, canvas, context, frame} = rig();
        frame.finish(pixelFrame());
        expect([canvas.width, canvas.height]).toEqual([WIDTH, HEIGHT]);
        expect(device.queue.submissions.length).toBe(1);
        const passes = device.submittedPasses;
        expect(passes.length).toBe(1);
        const attachment = colorAttachment(passes[0]);
        expect([attachment.loadOp, attachment.storeOp, attachment.clearValue]).toEqual(["clear", "store", clearColorOf(BLACK_RGB)]);
        expect(textureOf(attachment.view)).toBe(context.currentTextures[0]);
        expect(overlayPipelineLabel(device, passes[0])).toBe(OVERLAY.name);
        expect(passes[0].callsOf("draw").map(call => call.args[0])).toEqual([FULL_SCREEN_TRIANGLE_VERTICES]);
        expect(passes[0].ended).toBe(true);
        const upload = device.queue.textureWrites[0];
        expect([upload.texture.descriptor.format, upload.size, upload.layout.bytesPerRow]).toEqual([OVERLAY_TEXTURE_FORMAT, {width: WIDTH, height: HEIGHT}, WIDTH * RGBA_BYTES_PER_PIXEL]);
    });

    test("without a scene the canvas clears to the framebuffer's background, so antialiased overlay edges blend with it", () => {
        const {device, frame} = rig();
        const framebuffer = new PixelFramebuffer();
        framebuffer.beginFrame({widthPx: WIDTH, heightPx: HEIGHT}, BACKGROUND, UNIT_X, TRANSPARENT_ALPHA);
        frame.finish(framebuffer.toPixelFrame());
        const [overlayPass] = device.submittedPasses;
        expect([colorAttachment(overlayPass).loadOp, colorAttachment(overlayPass).clearValue]).toEqual(["clear", clearColorOf(BACKGROUND)]);
        expect(device.pipelines.map(pipeline => [...pipeline.fragment!.targets][0]?.blend?.color.srcFactor)).toEqual(["src-alpha"]);
    });

    test("a framebuffer that drew nothing is neither uploaded nor drawn, so without a scene or UI the overlay pass only clears the canvas to the background", () => {
        const {device, frame} = rig();
        frame.finish(framebufferFrame(NOTHING_DRAWN));
        const passes = device.submittedPasses;
        expect(passes.map(pass => [pass.descriptor.label, colorAttachment(pass).loadOp, colorAttachment(pass).clearValue, pass.callsOf("draw").length]))
            .toEqual([[OVERLAY_PASS_LABEL, "clear", clearColorOf(BACKGROUND), NO_DRAWS]]);
        expect(device.queue.textureWrites).toEqual([]);
    });

    test("with nothing on the overlay the UI pass clears the canvas to the background itself, a UI over a scene loads it, and a scene alone needs no other pass", () => {
        const {device, frame} = rig();
        const ui = new RecordingUi();
        frame.drawUi(ui);
        frame.finish(framebufferFrame(NOTHING_DRAWN));
        frame.beginScene(BACKGROUND, MULTISAMPLE_COUNT, WIDTH, HEIGHT, UNSCALED).end();
        frame.drawUi(ui);
        frame.finish(framebufferFrame(NOTHING_DRAWN));
        frame.beginScene(BACKGROUND, MULTISAMPLE_COUNT, WIDTH, HEIGHT, UNSCALED).end();
        frame.finish(framebufferFrame(NOTHING_DRAWN));
        expect(device.submittedPasses.map(pass => [pass.descriptor.label, colorAttachment(pass).loadOp])).toEqual([
            [UI_PASS_LABEL, "clear"], [SCENE_PASS_LABEL, "clear"], [UI_PASS_LABEL, "load"], [SCENE_PASS_LABEL, "clear"],
        ]);
        expect(colorAttachment(device.submittedPasses[0]).clearValue).toEqual(clearColorOf(BACKGROUND));
        expect([device.queue.submissions.length, device.queue.textureWrites.length]).toEqual([3, 0]);
    });

    test("a drawn tile uploads and draws the overlay, and an opaque background draws it with no tile drawn", () => {
        const {device, frame} = rig();
        frame.finish(framebufferFrame(ONE_TILE_DRAWN));
        frame.finish(framebufferFrame(NOTHING_DRAWN, OPAQUE_ALPHA));
        const passes = device.submittedPasses;
        expect(passes.map(pass => [overlayPipelineLabel(device, pass), pass.callsOf("draw").length])).toEqual([[OVERLAY.name, ONE_DRAW], [OVERLAY.name, ONE_DRAW]]);
        expect(device.queue.textureWrites.map(write => write.size)).toEqual([{width: WIDTH, height: HEIGHT}, {width: WIDTH, height: HEIGHT}]);
    });

    test("a scene pass clears to the background with reversed depth, resolves its multisamples into the canvas, and the overlay blends over it", () => {
        const {device, context, frame} = rig();
        const scene = frame.beginScene(BACKGROUND, MULTISAMPLE_COUNT, WIDTH, HEIGHT, UNSCALED);
        scene.end();
        frame.finish(pixelFrame());
        const [scenePass, overlayPass] = device.submittedPasses;
        const sceneColor = colorAttachment(scenePass);
        expect(sceneColor.clearValue).toEqual(clearColorOf(BACKGROUND));
        expect(textureOf(sceneColor.view)?.descriptor.sampleCount).toBe(MULTISAMPLE_COUNT);
        expect(textureOf(sceneColor.resolveTarget)).toBe(context.currentTextures[0]);
        const depth = scenePass.descriptor.depthStencilAttachment!;
        expect([depth.depthClearValue, depth.depthLoadOp, textureOf(depth.view)?.descriptor.format]).toEqual([0, "clear", DEPTH_FORMAT]);
        expect(colorAttachment(overlayPass).loadOp).toBe("load");
        expect(overlayPipelineLabel(device, overlayPass)).toBe(OVERLAY.name);
        expect([device.queue.submissions.length, context.currentTextures.length]).toEqual([1, 1]);
    });

    test("a single-sample scene draws straight into the canvas texture", () => {
        const {device, context, frame} = rig();
        frame.beginScene(BACKGROUND, SINGLE_SAMPLE_COUNT, WIDTH, HEIGHT, UNSCALED).end();
        frame.finish(pixelFrame());
        const sceneColor = colorAttachment(device.submittedPasses[0]);
        expect([textureOf(sceneColor.view), sceneColor.resolveTarget, sceneColor.storeOp]).toEqual([context.currentTextures[0], undefined, "store"]);
    });

    test("depth and multisample targets follow the canvas size and sample count, and are kept otherwise", () => {
        const {device, canvas, frame} = rig();
        const sceneTargets = () => device.textures.filter(texture => texture.descriptor.label?.startsWith("scene"));
        frame.beginScene(BACKGROUND, MULTISAMPLE_COUNT, WIDTH, HEIGHT, UNSCALED).end();
        frame.finish(pixelFrame());
        frame.beginScene(BACKGROUND, MULTISAMPLE_COUNT, WIDTH, HEIGHT, UNSCALED).end();
        frame.finish(pixelFrame());
        expect(sceneTargets().length).toBe(2);
        frame.beginScene(BACKGROUND, MULTISAMPLE_COUNT, RESIZED_WIDTH, RESIZED_HEIGHT, UNSCALED).end();
        frame.finish(pixelFrame(RESIZED_WIDTH, RESIZED_HEIGHT));
        expect([canvas.width, canvas.height]).toEqual([RESIZED_WIDTH, RESIZED_HEIGHT]);
        const live = sceneTargets().filter(texture => !texture.destroyed);
        expect(live.map(texture => texture.descriptor.size)).toEqual([{width: RESIZED_WIDTH, height: RESIZED_HEIGHT}, {width: RESIZED_WIDTH, height: RESIZED_HEIGHT}]);
        expect(sceneTargets().length).toBe(4);
        frame.beginScene(BACKGROUND, SINGLE_SAMPLE_COUNT, RESIZED_WIDTH, RESIZED_HEIGHT, UNSCALED).end();
        frame.finish(pixelFrame(RESIZED_WIDTH, RESIZED_HEIGHT));
        expect(sceneTargets().filter(texture => !texture.destroyed).map(texture => texture.descriptor.format)).toEqual([DEPTH_FORMAT]);
    });

    test("a render scale draws the scene into a canvas that many times the framebuffer, and the framebuffer-sized overlay stretches over it", () => {
        const {device, canvas, context, frame} = rig();
        const scaledSize = {width: WIDTH * DEVICE_RENDER_SCALE, height: HEIGHT * DEVICE_RENDER_SCALE};
        frame.beginScene(BACKGROUND, MULTISAMPLE_COUNT, WIDTH, HEIGHT, DEVICE_RENDER_SCALE).end();
        frame.finish(pixelFrame());
        expect([canvas.width, canvas.height]).toEqual([scaledSize.width, scaledSize.height]);
        const [scenePass, overlayPass] = device.submittedPasses;
        expect(textureOf(colorAttachment(scenePass).view)?.descriptor.size).toEqual(scaledSize);
        expect(textureOf(scenePass.descriptor.depthStencilAttachment!.view)?.descriptor.size).toEqual(scaledSize);
        expect(textureOf(colorAttachment(overlayPass).view)).toBe(context.currentTextures[0]);
        expect(context.currentTextures[0].descriptor.size).toEqual(scaledSize);
        expect([colorAttachment(overlayPass).loadOp, context.currentTextures.length, device.queue.submissions.length]).toEqual(["load", 1, 1]);
        expect(overlayPass.callsOf("draw").map(call => call.args[0])).toEqual([FULL_SCREEN_TRIANGLE_VERTICES]);
        expect(device.queue.textureWrites[0].size).toEqual({width: WIDTH, height: HEIGHT});
    });

    test("frames without a scene keep the last render scale, so the canvas is not resized between them", () => {
        const {canvas, context, frame} = rig();
        frame.beginScene(BACKGROUND, SINGLE_SAMPLE_COUNT, WIDTH, HEIGHT, DEVICE_RENDER_SCALE).end();
        frame.finish(pixelFrame());
        frame.finish(pixelFrame());
        expect([canvas.width, canvas.height]).toEqual([WIDTH * DEVICE_RENDER_SCALE, HEIGHT * DEVICE_RENDER_SCALE]);
        expect(context.currentTextures.length).toBe(2);
        frame.beginScene(BACKGROUND, SINGLE_SAMPLE_COUNT, WIDTH, HEIGHT, UNSCALED).end();
        frame.finish(pixelFrame());
        expect([canvas.width, canvas.height]).toEqual([WIDTH, HEIGHT]);
    });

    test("an HDR scene renders into a float target resolved from its multisamples, clears to the background in linear light, and is composed into the canvas before the overlay", () => {
        const {device, context, frame} = rig();
        const composer = new RecordingComposer();
        hdrFrame(frame, composer);
        const passes = device.submittedPasses;
        expect(passes.map(pass => pass.descriptor.label)).toEqual(["scene", COMPOSED_PASS_LABEL, "overlay"]);
        expect(device.queue.submissions.length).toBe(1);
        const sceneColor = colorAttachment(passes[0]);
        expect(sceneColor.clearValue).toEqual(linearClearColorOf(BACKGROUND));
        expect([textureOf(sceneColor.view)?.descriptor.format, textureOf(sceneColor.view)?.descriptor.sampleCount, sceneColor.storeOp]).toEqual([HDR_SCENE_FORMAT, MULTISAMPLE_COUNT, "discard"]);
        const resolved = textureOf(sceneColor.resolveTarget)!;
        expect([resolved.descriptor.label, resolved.descriptor.format, resolved.descriptor.size, resolved.descriptor.usage])
            .toEqual([HDR_SCENE_LABEL, HDR_SCENE_FORMAT, {width: WIDTH, height: HEIGHT}, GPU_TEXTURE_USAGE.RENDER_ATTACHMENT | GPU_TEXTURE_USAGE.TEXTURE_BINDING]);
        const [composition] = composer.compositions;
        expect([textureOf(composition.canvasView), composition.canvasFormat, composition.targets.sceneView]).toEqual([context.currentTextures[0], FORMAT, sceneColor.resolveTarget]);
        expect(composition.targets.bloomLevelCount).toBe(BLOOM_LEVELS);
        expect(liveHdrSizes(device)).toEqual(chainSizes(WIDTH, HEIGHT, BLOOM_LEVELS));
        expect(colorAttachment(passes[2]).loadOp).toBe("load");
        expect(overlayPipelineLabel(device, passes[2])).toBe(OVERLAY.name);
        expect(context.currentTextures.length).toBe(1);
    });

    test("a single-sample HDR scene draws straight into the float target", () => {
        const {device, frame} = rig();
        frame.beginHdrScene(BACKGROUND, SINGLE_SAMPLE_COUNT, WIDTH, HEIGHT, UNSCALED, NO_BLOOM).end();
        frame.composeHdrScene(new RecordingComposer());
        frame.finish(pixelFrame());
        const sceneColor = colorAttachment(device.submittedPasses[0]);
        expect([textureOf(sceneColor.view)?.descriptor.label, sceneColor.resolveTarget, sceneColor.storeOp]).toEqual([HDR_SCENE_LABEL, undefined, "store"]);
        expect(liveHdrSizes(device)).toEqual(chainSizes(WIDTH, HEIGHT, NO_BLOOM));
    });

    test("HDR targets are kept while the size and bloom levels hold, made again when either changes, capped by size, released by a display scene and by dispose", () => {
        const {device, frame} = rig();
        const composer = new RecordingComposer();
        hdrFrame(frame, composer);
        hdrFrame(frame, composer);
        expect(hdrTextures(device).length).toBe(1 + BLOOM_LEVELS);
        hdrFrame(frame, composer, WIDTH, HEIGHT, FEWER_BLOOM_LEVELS);
        expect(hdrTextures(device).filter(texture => texture.descriptor.label === HDR_SCENE_LABEL).length).toBe(1);
        expect(liveHdrSizes(device)).toEqual(chainSizes(WIDTH, HEIGHT, FEWER_BLOOM_LEVELS));
        hdrFrame(frame, composer, RESIZED_WIDTH, RESIZED_HEIGHT, FEWER_BLOOM_LEVELS);
        expect(liveHdrSizes(device)).toEqual(chainSizes(RESIZED_WIDTH, RESIZED_HEIGHT, FEWER_BLOOM_LEVELS));
        hdrFrame(frame, composer, TINY_WIDTH, TINY_HEIGHT, MANY_BLOOM_LEVELS);
        expect(liveHdrSizes(device)).toEqual(chainSizes(TINY_WIDTH, TINY_HEIGHT, LEVELS_FITTING_TINY));
        frame.beginScene(BACKGROUND, MULTISAMPLE_COUNT, TINY_WIDTH, TINY_HEIGHT, UNSCALED).end();
        frame.finish(pixelFrame(TINY_WIDTH, TINY_HEIGHT));
        expect(liveHdrSizes(device)).toEqual([]);
        expect(device.liveTextures().map(texture => texture.descriptor.format).sort()).toEqual([FORMAT, DEPTH_FORMAT, OVERLAY_TEXTURE_FORMAT].sort());
        hdrFrame(frame, composer);
        frame.dispose();
        expect(device.liveTextures().length).toBe(0);
    });

    test("composing needs an HDR scene begun in the same frame", () => {
        const {frame} = rig();
        const composer = new RecordingComposer();
        expect(() => frame.composeHdrScene(composer)).toThrow(COMPOSE_WITHOUT_HDR_SCENE);
        hdrFrame(frame, composer);
        expect(() => frame.composeHdrScene(composer)).toThrow(COMPOSE_WITHOUT_HDR_SCENE);
        frame.beginScene(BACKGROUND, MULTISAMPLE_COUNT, WIDTH, HEIGHT, UNSCALED).end();
        expect(() => frame.composeHdrScene(composer)).toThrow(COMPOSE_WITHOUT_HDR_SCENE);
        expect(composer.compositions.length).toBe(1);
    });

    test("a sprite layer without a scene sizes the canvas, clears it to the background and depth-tests against its own single-sample target cleared far", () => {
        const {device, canvas, context, frame} = rig();
        frame.beginSpriteLayer(BACKGROUND, WIDTH, HEIGHT, DEVICE_RENDER_SCALE).end();
        frame.finish(pixelFrame());
        const scaledSize = {width: WIDTH * DEVICE_RENDER_SCALE, height: HEIGHT * DEVICE_RENDER_SCALE};
        expect([canvas.width, canvas.height]).toEqual([scaledSize.width, scaledSize.height]);
        const [spritePass, overlayPass] = device.submittedPasses;
        expect(spritePass.descriptor.label).toBe(SPRITE_LAYER_LABEL);
        const color = colorAttachment(spritePass);
        expect([color.loadOp, color.storeOp, color.clearValue, textureOf(color.view), color.resolveTarget])
            .toEqual(["clear", "store", clearColorOf(BACKGROUND), context.currentTextures[0], undefined]);
        const depth = spritePass.descriptor.depthStencilAttachment!;
        const depthTexture = textureOf(depth.view)!;
        expect([depth.depthClearValue, depth.depthLoadOp, depth.depthStoreOp]).toEqual([SPRITE_LAYER_FAR_DEPTH, "clear", "discard"]);
        expect([depthTexture.descriptor.label, depthTexture.descriptor.format, depthTexture.descriptor.sampleCount, depthTexture.descriptor.size])
            .toEqual([SPRITE_LAYER_DEPTH_LABEL, DEPTH_FORMAT, SINGLE_SAMPLE_COUNT, scaledSize]);
        expect([colorAttachment(overlayPass).loadOp, overlayPipelineLabel(device, overlayPass)]).toEqual(["load", OVERLAY.name]);
        expect([device.queue.submissions.length, context.currentTextures.length]).toEqual([1, 1]);
    });

    test("a sprite layer after a scene pass loads the canvas the scene drew, keeps its size and uses its own depth target", () => {
        const {device, canvas, context, frame} = rig();
        frame.beginScene(BACKGROUND, MULTISAMPLE_COUNT, WIDTH, HEIGHT, UNSCALED).end();
        frame.beginSpriteLayer(BACKGROUND, WIDTH, HEIGHT, DEVICE_RENDER_SCALE).end();
        frame.finish(pixelFrame());
        expect([canvas.width, canvas.height]).toEqual([WIDTH, HEIGHT]);
        const [scenePass, spritePass, overlayPass] = device.submittedPasses;
        expect(colorAttachment(spritePass).loadOp).toBe("load");
        expect(textureOf(colorAttachment(spritePass).view)).toBe(context.currentTextures[0]);
        expect(textureOf(spritePass.descriptor.depthStencilAttachment!.view)).not.toBe(textureOf(scenePass.descriptor.depthStencilAttachment!.view));
        expect(colorAttachment(overlayPass).loadOp).toBe("load");
        expect([device.queue.submissions.length, context.currentTextures.length]).toEqual([1, 1]);
    });

    test("a sprite layer after a composed HDR scene loads the canvas and keeps the HDR targets", () => {
        const {device, frame} = rig();
        const composer = new RecordingComposer();
        frame.beginHdrScene(BACKGROUND, MULTISAMPLE_COUNT, WIDTH, HEIGHT, UNSCALED, BLOOM_LEVELS).end();
        frame.composeHdrScene(composer);
        frame.beginSpriteLayer(BACKGROUND, WIDTH, HEIGHT, UNSCALED).end();
        frame.finish(pixelFrame());
        const passes = device.submittedPasses;
        expect(passes.map(pass => pass.descriptor.label)).toEqual(["scene", COMPOSED_PASS_LABEL, SPRITE_LAYER_LABEL, "overlay"]);
        expect(colorAttachment(passes[2]).loadOp).toBe("load");
        expect(liveHdrSizes(device)).toEqual(chainSizes(WIDTH, HEIGHT, BLOOM_LEVELS));
    });

    test("the sprite depth target is kept while the canvas size holds, made again on resize and destroyed by dispose", () => {
        const {device, frame} = rig();
        const spriteDepths = () => device.textures.filter(texture => texture.descriptor.label === SPRITE_LAYER_DEPTH_LABEL);
        frame.beginSpriteLayer(BACKGROUND, WIDTH, HEIGHT, UNSCALED).end();
        frame.finish(pixelFrame());
        frame.beginSpriteLayer(BACKGROUND, WIDTH, HEIGHT, UNSCALED).end();
        frame.finish(pixelFrame());
        expect(spriteDepths().length).toBe(1);
        frame.beginSpriteLayer(BACKGROUND, RESIZED_WIDTH, RESIZED_HEIGHT, UNSCALED).end();
        frame.finish(pixelFrame(RESIZED_WIDTH, RESIZED_HEIGHT));
        expect(spriteDepths().filter(texture => !texture.destroyed).map(texture => texture.descriptor.size)).toEqual([{width: RESIZED_WIDTH, height: RESIZED_HEIGHT}]);
        expect(spriteDepths().length).toBe(2);
        frame.dispose();
        expect(device.liveTextures().length).toBe(0);
    });

    test("a frame whose sprite layer was abandoned by a resize at finish starts over on a fresh canvas texture", () => {
        const {device, context, frame} = rig();
        frame.beginSpriteLayer(BACKGROUND, WIDTH, HEIGHT, UNSCALED).end();
        frame.finish(pixelFrame(RESIZED_WIDTH, RESIZED_HEIGHT));
        const passes = device.submittedPasses;
        expect(passes.map(pass => pass.descriptor.label)).toEqual(["overlay"]);
        expect([colorAttachment(passes[0]).loadOp, context.currentTextures.length]).toEqual(["clear", 2]);
    });

    test("an empty frame submits nothing", () => {
        const {device, frame} = rig();
        frame.finish(pixelFrame(0, 0));
        expect(device.queue.submissions.length).toBe(0);
        expect(frame.framesInFlight).toBe(0);
    });

    test("a frame's UI is encoded in its own pass after the overlay, loading and storing the canvas the overlay drew, once the canvas has the frame's size", () => {
        const {device, canvas, context, frame} = rig();
        const ui = new RecordingUi();
        frame.drawUi(ui);
        expect(device.encoders.length).toBe(0);
        frame.finish(pixelFrame(RESIZED_WIDTH, RESIZED_HEIGHT));
        const passes = device.submittedPasses;
        expect(passes.map(pass => pass.descriptor.label)).toEqual([OVERLAY_PASS_LABEL, UI_PASS_LABEL]);
        const attachment = colorAttachment(passes[1]);
        expect([attachment.loadOp, attachment.storeOp, textureOf(attachment.view) === context.currentTextures[0]]).toEqual(["load", "store", true]);
        expect(ui.encoded.map(({pass, canvasWidthPx, canvasHeightPx}) => [pass === passes[1], canvasWidthPx, canvasHeightPx])).toEqual([[true, RESIZED_WIDTH, RESIZED_HEIGHT]]);
        expect([passes[1].callsOf("draw").map(call => call.args), passes[1].ended, device.queue.submissions.length]).toEqual([[[UI_VERTICES]], true, 1]);
        expect([canvas.width, canvas.height]).toEqual([RESIZED_WIDTH, RESIZED_HEIGHT]);
    });

    test("the UI is drawn over the scene and the overlay, whenever in the frame it was handed over", () => {
        const {device, frame} = rig();
        const ui = new RecordingUi();
        frame.drawUi(ui);
        frame.beginScene(BACKGROUND, MULTISAMPLE_COUNT, WIDTH, HEIGHT, UNSCALED).end();
        frame.finish(pixelFrame());
        expect(device.submittedPasses.map(pass => pass.descriptor.label)).toEqual([SCENE_PASS_LABEL, OVERLAY_PASS_LABEL, UI_PASS_LABEL]);
    });

    test("a UI is drawn in the frame it was handed to only, and an empty frame drops it", () => {
        const {device, frame} = rig();
        const ui = new RecordingUi();
        frame.drawUi(ui);
        frame.finish(pixelFrame());
        frame.finish(pixelFrame());
        frame.drawUi(ui);
        frame.finish(pixelFrame(0, 0));
        frame.finish(pixelFrame());
        expect(ui.encoded.length).toBe(1);
        expect(device.submittedPasses.filter(pass => pass.descriptor.label === UI_PASS_LABEL).length).toBe(1);
    });

    test("dispose destroys the targets and the overlay texture", () => {
        const {device, frame} = rig();
        frame.beginScene(BACKGROUND, MULTISAMPLE_COUNT, WIDTH, HEIGHT, UNSCALED).end();
        frame.finish(pixelFrame());
        frame.dispose();
        expect(device.liveTextures().length).toBe(0);
    });
});

describe("GpuCanvasPixelPresenter", () => {
    test("overlays the scene, takes its size from the page surface and reports the screen unit of each frame", () => {
        const {device, frame} = rig();
        const surface = new MemoryPixelPresenter({widthPx: WIDTH, heightPx: HEIGHT});
        const reported: [number, number][] = [];
        const presenter = new GpuCanvasPixelPresenter(surface, new GpuDeviceResource(device, frame), (x, y) => reported.push([x, y]));
        let resized = 0;
        presenter.onResize(() => resized++);
        surface.resize(RESIZED_WIDTH, RESIZED_HEIGHT);
        expect([presenter.overlaysScene, presenter.size(), resized]).toEqual([true, {widthPx: RESIZED_WIDTH, heightPx: RESIZED_HEIGHT}, 1]);
        presenter.present(pixelFrame());
        expect(reported).toEqual([[UNIT_X, UNIT_Y]]);
        expect(device.queue.submissions.length).toBe(1);
    });

    test(`is backlogged while ${MAX_GPU_FRAMES_IN_FLIGHT} submitted frames are unfinished on the GPU`, async () => {
        const {device, frame} = rig();
        const presenter = new GpuCanvasPixelPresenter(new MemoryPixelPresenter(), new GpuDeviceResource(device, frame), () => {});
        presenter.present(pixelFrame());
        expect(presenter.backlogged()).toBe(false);
        presenter.present(pixelFrame());
        expect(presenter.backlogged()).toBe(true);
        device.queue.completeSubmittedWork();
        await nextTask();
        expect([presenter.backlogged(), frame.framesInFlight]).toEqual([false, 0]);
    });

    test("tells its presented listeners each time a submitted frame finishes on the GPU, until they stop listening", async () => {
        const {device, frame} = rig();
        const presenter = new GpuCanvasPixelPresenter(new MemoryPixelPresenter(), new GpuDeviceResource(device, frame), () => {});
        const inFlightWhenHeard: number[] = [];
        const stopListening = presenter.onPresented(() => inFlightWhenHeard.push(frame.framesInFlight));
        presenter.present(pixelFrame());
        presenter.present(pixelFrame());
        device.queue.completeSubmittedWork();
        await nextTask();
        expect(inFlightWhenHeard).toEqual([1, 0]);
        stopListening();
        presenter.present(pixelFrame());
        device.queue.completeSubmittedWork();
        await nextTask();
        expect(inFlightWhenHeard).toEqual([1, 0]);
    });

    test("dispose releases the device once", () => {
        const {device, frame} = rig();
        let releases = 0;
        const presenter = new GpuCanvasPixelPresenter(new MemoryPixelPresenter(), new GpuDeviceResource(device, frame, () => releases++), () => {});
        presenter.dispose();
        presenter.dispose();
        expect(releases).toBe(1);
    });
});
