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
import {Color} from "../../engine/rendering/color";
import {DRAWN_TILE_SIZE_PX} from "../pixels/pixelDrawnTiles";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice, FakeGpuTexture} from "./testing/fakeGpuDevice";
import type {FakeGpuTextureView, FakeRenderPass} from "./testing/fakeGpuDevice";
import {nextTask} from "./testing/gpuTestWorld";

const FORMAT: GPUTextureFormat = "bgra8unorm";
const WIDTH = 64, HEIGHT = 32;
const RESIZED_WIDTH = 128, RESIZED_HEIGHT = 48;
const BACKGROUND = Color.hex("#102030");
const UNIT_X = 8, UNIT_Y = 16;
const UNSCALED = MIN_RENDER_SCALE;
const DEVICE_RENDER_SCALE = 2;
const BLOOM_LEVELS = 3;
const TINY_WIDTH = 4, TINY_HEIGHT = 2;
const COMPOSED_PASS_LABEL = "composed";
const SCENE_PASS_LABEL = "scene";
const UI_VERTICES = 4;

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

interface SceneSize {
    readonly samples?: number;
    readonly widthPx?: number;
    readonly heightPx?: number;
    readonly scale?: number;
    readonly bloomLevels?: number;
}

class Rig {
    public readonly device = new FakeGpuDevice();
    public readonly canvas = new FakeCanvas();
    public readonly context = new FakeCanvasContext(this.canvas, FORMAT);
    public readonly frame = new GpuFrame(this.device, this.context, this.canvas, FORMAT);

    public drawScene({samples = MULTISAMPLE_COUNT, widthPx = WIDTH, heightPx = HEIGHT, scale = UNSCALED}: SceneSize = {}): void {
        this.frame.beginScene(BACKGROUND, samples, widthPx, heightPx, scale).end();
    }

    public drawHdrScene(composer: GpuHdrSceneComposer, {samples = MULTISAMPLE_COUNT, widthPx = WIDTH, heightPx = HEIGHT, scale = UNSCALED, bloomLevels = BLOOM_LEVELS}: SceneSize = {}): void {
        this.frame.beginHdrScene(BACKGROUND, samples, widthPx, heightPx, scale, bloomLevels).end();
        this.frame.composeHdrScene(composer);
    }

    public drawSprites({widthPx = WIDTH, heightPx = HEIGHT, scale = UNSCALED}: SceneSize = {}): void {
        this.frame.beginSpriteLayer(BACKGROUND, widthPx, heightPx, scale).end();
    }

    public get canvasSize(): number[] {
        return [this.canvas.width, this.canvas.height];
    }

    public passes(): (string | undefined)[][] {
        return this.device.submittedPasses.map(pass => [pass.descriptor.label, colorAttachment(pass).loadOp]);
    }

    public liveSizes(...labels: string[]): GPUExtent3D[] {
        return this.device.liveTextures().filter(texture => labels.some(label => texture.descriptor.label?.startsWith(label))).map(texture => texture.descriptor.size);
    }
}

function sizeOf(widthPx: number, heightPx: number, scale: number = UNSCALED): GPUExtent3D {
    return {width: widthPx * scale, height: heightPx * scale};
}

function chainSizes(widthPx: number, heightPx: number, levels: number): GPUExtent3D[] {
    return [sizeOf(widthPx, heightPx), ...Array.from({length: levels}, (_, level) => sizeOf(bloomLevelPx(widthPx, level), bloomLevelPx(heightPx, level)))];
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

function drawsOf(pass: FakeRenderPass): unknown[] {
    const pipelines = pass.callsOf("setPipeline").map(call => (call.args[0] as GPURenderPipelineDescriptor).label);
    return [...pipelines, ...pass.callsOf("draw").map(call => call.args[0])];
}

const OVERLAY_DRAWN = [OVERLAY.name, FULL_SCREEN_TRIANGLE_VERTICES];

describe("GpuFrame", () => {
    test("finishing a frame without a scene clears the canvas to black, blends the 2D overlay over it and submits once", () => {
        const {device, canvas, context, frame} = new Rig();
        frame.finish(pixelFrame());
        expect([canvas.width, canvas.height, device.queue.submissions.length, device.submittedPasses.length]).toEqual([WIDTH, HEIGHT, 1, 1]);
        const [pass] = device.submittedPasses, attachment = colorAttachment(pass);
        expect([attachment.loadOp, attachment.storeOp, attachment.clearValue, textureOf(attachment.view)]).toEqual(["clear", "store", clearColorOf(Color.BLACK), context.currentTextures[0]]);
        expect([drawsOf(pass), pass.ended]).toEqual([OVERLAY_DRAWN, true]);
        expect(device.pipelines.map(pipeline => [...pipeline.fragment!.targets][0]?.blend?.color.srcFactor)).toEqual(["src-alpha"]);
        const upload = device.queue.textureWrites[0];
        expect([upload.texture.descriptor.format, upload.size, upload.layout.bytesPerRow]).toEqual([OVERLAY_TEXTURE_FORMAT, sizeOf(WIDTH, HEIGHT), WIDTH * RGBA_BYTES_PER_PIXEL]);
    });

    test("without a scene the canvas clears to the framebuffer's background, and the overlay is uploaded and drawn only for a drawn tile or an opaque background", () => {
        for (const [drawnTiles, backgroundAlpha, overlay] of [[0, TRANSPARENT_ALPHA, []], [1, TRANSPARENT_ALPHA, OVERLAY_DRAWN], [0, OPAQUE_ALPHA, OVERLAY_DRAWN]] as const) {
            const {device, frame} = new Rig();
            frame.finish(framebufferFrame(drawnTiles, backgroundAlpha));
            expect(device.submittedPasses.map(pass => [pass.descriptor.label, colorAttachment(pass).loadOp, colorAttachment(pass).clearValue, drawsOf(pass)]))
                .toEqual([[OVERLAY_PASS_LABEL, "clear", clearColorOf(BACKGROUND), [...overlay]]]);
            expect(device.queue.textureWrites.map(write => write.size)).toEqual(overlay.length === 0 ? [] : [sizeOf(WIDTH, HEIGHT)]);
        }
    });

    test("with nothing on the overlay the UI pass clears the canvas to the background itself, a UI over a scene loads it, and a scene alone needs no other pass", () => {
        const rig = new Rig(), {device, frame} = rig, ui = new RecordingUi();
        frame.drawUi(ui);
        frame.finish(framebufferFrame(0));
        rig.drawScene();
        frame.drawUi(ui);
        frame.finish(framebufferFrame(0));
        rig.drawScene();
        frame.finish(framebufferFrame(0));
        expect(rig.passes()).toEqual([[UI_PASS_LABEL, "clear"], [SCENE_PASS_LABEL, "clear"], [UI_PASS_LABEL, "load"], [SCENE_PASS_LABEL, "clear"]]);
        expect(colorAttachment(device.submittedPasses[0]).clearValue).toEqual(clearColorOf(BACKGROUND));
        expect([device.queue.submissions.length, device.queue.textureWrites.length]).toEqual([3, 0]);
    });

    test("a scene pass clears to the background with reversed depth, resolves its multisamples into the canvas or draws a single sample straight into it, and the overlay blends over it", () => {
        for (const samples of [MULTISAMPLE_COUNT, SINGLE_SAMPLE_COUNT]) {
            const rig = new Rig(), {device, context, frame} = rig;
            rig.drawScene({samples});
            frame.finish(pixelFrame());
            const [scenePass, overlayPass] = device.submittedPasses, color = colorAttachment(scenePass), depth = scenePass.descriptor.depthStencilAttachment!, [canvas] = context.currentTextures;
            expect(color.clearValue).toEqual(clearColorOf(BACKGROUND));
            if (samples === SINGLE_SAMPLE_COUNT) expect([textureOf(color.view), color.resolveTarget, color.storeOp]).toEqual([canvas, undefined, "store"]);
            else expect([textureOf(color.view)?.descriptor.sampleCount, textureOf(color.resolveTarget)]).toEqual([samples, canvas]);
            expect([depth.depthClearValue, depth.depthLoadOp, textureOf(depth.view)?.descriptor.format]).toEqual([0, "clear", DEPTH_FORMAT]);
            expect([colorAttachment(overlayPass).loadOp, drawsOf(overlayPass)]).toEqual(["load", OVERLAY_DRAWN]);
            expect([device.queue.submissions.length, context.currentTextures.length]).toEqual([1, 1]);
        }
    });

    test("depth and multisample targets follow the canvas size and sample count, are kept otherwise and destroyed by dispose", () => {
        const rig = new Rig(), {device, frame} = rig, resized = {widthPx: RESIZED_WIDTH, heightPx: RESIZED_HEIGHT};
        for (let i = 0; i < 2; i++) {
            rig.drawScene();
            frame.finish(pixelFrame());
        }
        const made = () => device.textures.filter(texture => texture.descriptor.label?.startsWith(SCENE_PASS_LABEL)).length;
        expect(made()).toBe(2);
        rig.drawScene(resized);
        frame.finish(pixelFrame(RESIZED_WIDTH, RESIZED_HEIGHT));
        expect([rig.canvasSize, made(), rig.liveSizes(SCENE_PASS_LABEL)]).toEqual([[RESIZED_WIDTH, RESIZED_HEIGHT], 4, [sizeOf(RESIZED_WIDTH, RESIZED_HEIGHT), sizeOf(RESIZED_WIDTH, RESIZED_HEIGHT)]]);
        rig.drawScene({...resized, samples: SINGLE_SAMPLE_COUNT});
        frame.finish(pixelFrame(RESIZED_WIDTH, RESIZED_HEIGHT));
        expect(device.liveTextures().map(texture => texture.descriptor.format).sort()).toEqual([DEPTH_FORMAT, OVERLAY_TEXTURE_FORMAT].sort());
        frame.dispose();
        expect(device.liveTextures()).toEqual([]);
    });

    test("a render scale draws the scene into a canvas that many times the framebuffer, the framebuffer-sized overlay stretches over it, and frames without a scene keep the scale", () => {
        const rig = new Rig(), {device, context, frame} = rig, scaledSize = sizeOf(WIDTH, HEIGHT, DEVICE_RENDER_SCALE), scaledCanvas = [WIDTH * DEVICE_RENDER_SCALE, HEIGHT * DEVICE_RENDER_SCALE];
        rig.drawScene({scale: DEVICE_RENDER_SCALE});
        frame.finish(pixelFrame());
        const [scenePass, overlayPass] = device.submittedPasses;
        expect([rig.canvasSize, context.currentTextures.map(texture => texture.descriptor.size)]).toEqual([scaledCanvas, [scaledSize]]);
        expect([colorAttachment(scenePass).view, scenePass.descriptor.depthStencilAttachment!.view].map(view => textureOf(view)?.descriptor.size)).toEqual([scaledSize, scaledSize]);
        expect([textureOf(colorAttachment(overlayPass).view), drawsOf(overlayPass), device.queue.textureWrites[0].size]).toEqual([context.currentTextures[0], OVERLAY_DRAWN, sizeOf(WIDTH, HEIGHT)]);
        frame.finish(pixelFrame());
        expect([rig.canvasSize, context.currentTextures.length]).toEqual([scaledCanvas, 2]);
        rig.drawScene();
        frame.finish(pixelFrame());
        expect(rig.canvasSize).toEqual([WIDTH, HEIGHT]);
    });

    test("an HDR scene renders into a float target resolved from its multisamples, clears to the background in linear light, and is composed into the canvas before the sprites and the overlay", () => {
        const rig = new Rig(), {device, context, frame} = rig, composer = new RecordingComposer();
        rig.drawHdrScene(composer);
        rig.drawSprites();
        frame.finish(pixelFrame());
        expect(rig.passes()).toEqual([[SCENE_PASS_LABEL, "clear"], [COMPOSED_PASS_LABEL, "clear"], [SPRITE_LAYER_LABEL, "load"], [OVERLAY_PASS_LABEL, "load"]]);
        expect([device.queue.submissions.length, context.currentTextures.length]).toEqual([1, 1]);
        const color = colorAttachment(device.submittedPasses[0]), drawn = textureOf(color.view)!.descriptor, resolved = textureOf(color.resolveTarget)!.descriptor;
        expect([color.clearValue, color.storeOp, drawn.format, drawn.sampleCount]).toEqual([linearClearColorOf(BACKGROUND), "discard", HDR_SCENE_FORMAT, MULTISAMPLE_COUNT]);
        expect([resolved.label, resolved.format, resolved.size, resolved.usage])
            .toEqual([HDR_SCENE_LABEL, HDR_SCENE_FORMAT, sizeOf(WIDTH, HEIGHT), GPU_TEXTURE_USAGE.RENDER_ATTACHMENT | GPU_TEXTURE_USAGE.TEXTURE_BINDING]);
        const [{targets, canvasView, canvasFormat}] = composer.compositions;
        expect([textureOf(canvasView), canvasFormat, targets.sceneView, targets.bloomLevelCount]).toEqual([context.currentTextures[0], FORMAT, color.resolveTarget, BLOOM_LEVELS]);
        expect(rig.liveSizes(HDR_SCENE_LABEL, BLOOM_LEVEL_LABEL)).toEqual(chainSizes(WIDTH, HEIGHT, BLOOM_LEVELS));
    });

    test("a single-sample HDR scene draws straight into the float target", () => {
        const rig = new Rig();
        rig.drawHdrScene(new RecordingComposer(), {samples: SINGLE_SAMPLE_COUNT, bloomLevels: 0});
        rig.frame.finish(pixelFrame());
        const color = colorAttachment(rig.device.submittedPasses[0]);
        expect([textureOf(color.view)?.descriptor.label, color.resolveTarget, color.storeOp]).toEqual([HDR_SCENE_LABEL, undefined, "store"]);
        expect(rig.liveSizes(HDR_SCENE_LABEL, BLOOM_LEVEL_LABEL)).toEqual(chainSizes(WIDTH, HEIGHT, 0));
    });

    test("HDR targets are kept while the size and bloom levels hold, made again when either changes, capped by size, released by a display scene and by dispose", () => {
        const rig = new Rig(), {device, frame} = rig, composer = new RecordingComposer();
        const made = (label: string) => device.textures.filter(texture => texture.descriptor.label === label).length;
        const sizesAfter = (widthPx: number, heightPx: number, bloomLevels: number) => {
            rig.drawHdrScene(composer, {widthPx, heightPx, bloomLevels});
            frame.finish(pixelFrame(widthPx, heightPx));
            return rig.liveSizes(HDR_SCENE_LABEL, BLOOM_LEVEL_LABEL);
        };
        for (let i = 0; i < 2; i++) expect(sizesAfter(WIDTH, HEIGHT, BLOOM_LEVELS)).toEqual(chainSizes(WIDTH, HEIGHT, BLOOM_LEVELS));
        expect(made(BLOOM_LEVEL_LABEL)).toBe(BLOOM_LEVELS);
        expect([sizesAfter(WIDTH, HEIGHT, 2), made(HDR_SCENE_LABEL)]).toEqual([chainSizes(WIDTH, HEIGHT, 2), 1]);
        expect(sizesAfter(RESIZED_WIDTH, RESIZED_HEIGHT, 2)).toEqual(chainSizes(RESIZED_WIDTH, RESIZED_HEIGHT, 2));
        expect(sizesAfter(TINY_WIDTH, TINY_HEIGHT, 6)).toEqual(chainSizes(TINY_WIDTH, TINY_HEIGHT, 1));
        rig.drawScene({widthPx: TINY_WIDTH, heightPx: TINY_HEIGHT});
        frame.finish(pixelFrame(TINY_WIDTH, TINY_HEIGHT));
        expect(device.liveTextures().map(texture => texture.descriptor.format).sort()).toEqual([FORMAT, DEPTH_FORMAT, OVERLAY_TEXTURE_FORMAT].sort());
        sizesAfter(WIDTH, HEIGHT, BLOOM_LEVELS);
        frame.dispose();
        expect(device.liveTextures()).toEqual([]);
    });

    test("composing needs an HDR scene begun in the same frame", () => {
        const rig = new Rig(), {frame} = rig, composer = new RecordingComposer(), composeAlone = () => frame.composeHdrScene(composer);
        expect(composeAlone).toThrow(COMPOSE_WITHOUT_HDR_SCENE);
        rig.drawHdrScene(composer);
        frame.finish(pixelFrame());
        expect(composeAlone).toThrow(COMPOSE_WITHOUT_HDR_SCENE);
        rig.drawScene();
        expect(composeAlone).toThrow(COMPOSE_WITHOUT_HDR_SCENE);
        expect(composer.compositions.length).toBe(1);
    });

    test("a sprite layer without a scene sizes the canvas, clears it to the background and depth-tests against its own single-sample target cleared far", () => {
        const rig = new Rig(), {device, context, frame} = rig, scaledSize = sizeOf(WIDTH, HEIGHT, DEVICE_RENDER_SCALE);
        rig.drawSprites({scale: DEVICE_RENDER_SCALE});
        frame.finish(pixelFrame());
        expect([rig.canvasSize, rig.passes()]).toEqual([[WIDTH * DEVICE_RENDER_SCALE, HEIGHT * DEVICE_RENDER_SCALE], [[SPRITE_LAYER_LABEL, "clear"], [OVERLAY_PASS_LABEL, "load"]]]);
        const [spritePass] = device.submittedPasses, color = colorAttachment(spritePass), depth = spritePass.descriptor.depthStencilAttachment!, {label, format, sampleCount, size} = textureOf(depth.view)!.descriptor;
        expect([color.storeOp, color.clearValue, textureOf(color.view), color.resolveTarget]).toEqual(["store", clearColorOf(BACKGROUND), context.currentTextures[0], undefined]);
        expect([depth.depthClearValue, depth.depthLoadOp, depth.depthStoreOp]).toEqual([SPRITE_LAYER_FAR_DEPTH, "clear", "discard"]);
        expect([label, format, sampleCount, size]).toEqual([SPRITE_LAYER_DEPTH_LABEL, DEPTH_FORMAT, SINGLE_SAMPLE_COUNT, scaledSize]);
        expect([device.queue.submissions.length, context.currentTextures.length]).toEqual([1, 1]);
    });

    test("a sprite layer after a scene pass loads the canvas the scene drew, keeps its size and uses its own depth target", () => {
        const rig = new Rig(), {device, context, frame} = rig;
        rig.drawScene();
        rig.drawSprites({scale: DEVICE_RENDER_SCALE});
        frame.finish(pixelFrame());
        expect([rig.canvasSize, rig.passes()]).toEqual([[WIDTH, HEIGHT], [[SCENE_PASS_LABEL, "clear"], [SPRITE_LAYER_LABEL, "load"], [OVERLAY_PASS_LABEL, "load"]]]);
        const [sceneDepth, spriteDepth] = device.submittedPasses.map(pass => textureOf(pass.descriptor.depthStencilAttachment?.view));
        expect([textureOf(colorAttachment(device.submittedPasses[1]).view), spriteDepth === sceneDepth]).toEqual([context.currentTextures[0], false]);
        expect([device.queue.submissions.length, context.currentTextures.length]).toEqual([1, 1]);
    });

    test("the sprite depth target is kept while the canvas size holds, made again on resize and destroyed by dispose", () => {
        const rig = new Rig(), {device, frame} = rig, resized = {widthPx: RESIZED_WIDTH, heightPx: RESIZED_HEIGHT};
        for (const size of [{widthPx: WIDTH, heightPx: HEIGHT}, {widthPx: WIDTH, heightPx: HEIGHT}, resized]) {
            rig.drawSprites(size);
            frame.finish(pixelFrame(size.widthPx, size.heightPx));
        }
        expect(rig.liveSizes(SPRITE_LAYER_DEPTH_LABEL)).toEqual([sizeOf(RESIZED_WIDTH, RESIZED_HEIGHT)]);
        expect(device.textures.filter(texture => texture.descriptor.label === SPRITE_LAYER_DEPTH_LABEL).length).toBe(2);
        frame.dispose();
        expect(device.liveTextures()).toEqual([]);
    });

    test("a frame whose sprite layer was abandoned by a resize at finish starts over on a fresh canvas texture", () => {
        const rig = new Rig();
        rig.drawSprites();
        rig.frame.finish(pixelFrame(RESIZED_WIDTH, RESIZED_HEIGHT));
        expect([rig.passes(), rig.context.currentTextures.length]).toEqual([[[OVERLAY_PASS_LABEL, "clear"]], 2]);
    });

    test("a frame's UI is encoded in its own pass after the overlay, storing the canvas the overlay drew, once the canvas has the frame's size", () => {
        const rig = new Rig(), {device, context, frame} = rig, ui = new RecordingUi();
        frame.drawUi(ui);
        expect(device.encoders.length).toBe(0);
        frame.finish(pixelFrame(RESIZED_WIDTH, RESIZED_HEIGHT));
        expect(rig.passes()).toEqual([[OVERLAY_PASS_LABEL, "clear"], [UI_PASS_LABEL, "load"]]);
        const uiPass = device.submittedPasses[1], attachment = colorAttachment(uiPass);
        expect([attachment.storeOp, textureOf(attachment.view), uiPass.ended, drawsOf(uiPass)]).toEqual(["store", context.currentTextures[0], true, [UI_VERTICES]]);
        expect(ui.encoded).toEqual([{pass: uiPass, canvasWidthPx: RESIZED_WIDTH, canvasHeightPx: RESIZED_HEIGHT}]);
        expect([rig.canvasSize, device.queue.submissions.length]).toEqual([[RESIZED_WIDTH, RESIZED_HEIGHT], 1]);
    });

    test("a UI is drawn over the scene and the overlay of the frame it was handed to only, whenever in it, and an empty frame submits nothing and drops it", () => {
        const rig = new Rig(), {device, frame} = rig, ui = new RecordingUi();
        frame.drawUi(ui);
        rig.drawScene();
        frame.finish(pixelFrame());
        frame.finish(pixelFrame());
        frame.drawUi(ui);
        frame.finish(pixelFrame(0, 0));
        expect([device.queue.submissions.length, frame.framesInFlight]).toEqual([2, 2]);
        frame.finish(pixelFrame());
        expect(rig.passes().map(([label]) => label)).toEqual([SCENE_PASS_LABEL, OVERLAY_PASS_LABEL, UI_PASS_LABEL, OVERLAY_PASS_LABEL, OVERLAY_PASS_LABEL]);
        expect(ui.encoded.length).toBe(1);
    });
});

describe("GpuCanvasPixelPresenter", () => {
    test("overlays the scene, takes its size from the page surface and reports the screen unit of each frame", () => {
        const {device, frame} = new Rig(), surface = new MemoryPixelPresenter({widthPx: WIDTH, heightPx: HEIGHT});
        const reported: [number, number][] = [];
        const presenter = new GpuCanvasPixelPresenter(surface, new GpuDeviceResource(device, frame), (x, y) => reported.push([x, y]));
        let resized = 0;
        presenter.onResize(() => resized++);
        surface.resize(RESIZED_WIDTH, RESIZED_HEIGHT);
        expect([presenter.overlaysScene, presenter.size(), resized]).toEqual([true, {widthPx: RESIZED_WIDTH, heightPx: RESIZED_HEIGHT}, 1]);
        presenter.present(pixelFrame());
        expect([reported, device.queue.submissions.length]).toEqual([[[UNIT_X, UNIT_Y]], 1]);
    });

    test(`is backlogged while ${MAX_GPU_FRAMES_IN_FLIGHT} submitted frames are unfinished on the GPU, and tells its listeners each time one finishes, until they stop listening`, async () => {
        const {device, frame} = new Rig(), presenter = new GpuCanvasPixelPresenter(new MemoryPixelPresenter(), new GpuDeviceResource(device, frame), () => {});
        const inFlightWhenHeard: number[] = [], stopListening = presenter.onPresented(() => inFlightWhenHeard.push(frame.framesInFlight));
        const finishOnGpu = async () => {
            device.queue.completeSubmittedWork();
            await nextTask();
        };
        const backlogged = [1, 2].map(() => {
            presenter.present(pixelFrame());
            return presenter.backlogged();
        });
        await finishOnGpu();
        expect([backlogged, presenter.backlogged(), inFlightWhenHeard]).toEqual([[false, true], false, [1, 0]]);
        stopListening();
        presenter.present(pixelFrame());
        await finishOnGpu();
        expect(inFlightWhenHeard).toEqual([1, 0]);
    });

    test("dispose releases the device once", () => {
        const {device, frame} = new Rig();
        let releases = 0;
        const presenter = new GpuCanvasPixelPresenter(new MemoryPixelPresenter(), new GpuDeviceResource(device, frame, () => releases++), () => {});
        presenter.dispose();
        presenter.dispose();
        expect(releases).toBe(1);
    });
});
