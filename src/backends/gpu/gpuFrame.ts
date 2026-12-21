import type {PixelFrame} from "../pixels/pixelFrame";
import {rgbOfPixel} from "../pixels/pixelPacking";
import {PresentationStats} from "../../engine/rendering/presentationStats";
import {CHANNEL_MASK, CHANNEL_MAX, GREEN_SHIFT, RED_SHIFT} from "../../engine/rendering/packedRgb";
import {GPU_TEXTURE_USAGE} from "./gpuTypes";
import type {GpuCanvasContext, GpuCanvasSurface, GpuDevice} from "./gpuTypes";
import {GpuOverlayPass} from "./gpuOverlayPass";
import {effectiveRenderScale, MIN_RENDER_SCALE, renderTargetPx, SINGLE_SAMPLE_COUNT} from "./gpuMeshPassSettings";
import {bloomLevelCountFor, GpuHdrTargets} from "./gpuHdrTargets";
import type {GpuHdrSceneComposer} from "./gpuHdrTargets";
import {HDR_SCENE_FORMAT} from "./gpuSceneOutput";
import {linearClearColorOf} from "./gpuColorSpace";

export const DEPTH_FORMAT: GPUTextureFormat = "depth32float";
export const COMPOSE_WITHOUT_HDR_SCENE = "GpuFrame.composeHdrScene needs beginHdrScene earlier in the same frame";
export const SPRITE_LAYER_FAR_DEPTH = 1;
export const SPRITE_LAYER_LABEL = "sprites";
export const SPRITE_LAYER_DEPTH_LABEL = "sprite depth";
export const UI_PASS_LABEL = "ui";
export const OVERLAY_PASS_LABEL = "overlay";
export const FRAME_ENCODER: GPUCommandEncoderDescriptor = {label: "frame"};
export const FRAME_FINISHED = "finished";
export const FRAME_REPEATED = "repeated";
export type GpuFrameFinish = typeof FRAME_FINISHED | typeof FRAME_REPEATED;
const REVERSED_DEPTH_CLEAR = 0;
const OPAQUE_CLEAR_ALPHA = 1;
const BLACK_RGB = 0;

function releaseNothing(): void {
}

function loadOpOver(canvasDrawn: boolean): GPULoadOp {
    return canvasDrawn ? "load" : "clear";
}

export function clearColorOf(rgb: number): GPUColor {
    return {
        r: ((rgb >> RED_SHIFT) & CHANNEL_MASK) / CHANNEL_MAX,
        g: ((rgb >> GREEN_SHIFT) & CHANNEL_MASK) / CHANNEL_MAX,
        b: (rgb & CHANNEL_MASK) / CHANNEL_MAX,
        a: OPAQUE_CLEAR_ALPHA,
    };
}

export interface GpuFrameUi {
    encodeUi(pass: GPURenderPassEncoder, frame: GpuFrame): void;
}

export interface GpuFrameRepeats {
    readonly canvasView: GPUTextureView;
    encoder(): GPUCommandEncoder;
    submitUnlessRepeated(encoder: GPUCommandEncoder, shape: readonly number[], canvasViewOf: () => GPUTextureView): boolean;
    forgetPresentedFrame(): void;
    dispose(): void;
}

interface SceneTargets {
    readonly widthPx: number;
    readonly heightPx: number;
    readonly sampleCount: number;
    readonly colorFormat: GPUTextureFormat;
    readonly depth: GPUTexture;
    readonly depthView: GPUTextureView;
    readonly multisampled: GPUTexture | undefined;
    readonly multisampledView: GPUTextureView | undefined;
}

interface SpriteLayerDepth {
    readonly widthPx: number;
    readonly heightPx: number;
    readonly texture: GPUTexture;
    readonly view: GPUTextureView;
}

export class GpuFrame {
    public readonly stats = new PresentationStats();
    private readonly overlay: GpuOverlayPass;
    private encoder: GPUCommandEncoder | undefined;
    private canvasTexture: GPUTexture | undefined;
    private sceneDrawn = false;
    private hdrSceneEncoded = false;
    private targets: SceneTargets | undefined;
    private hdrTargets: GpuHdrTargets | undefined;
    private spriteLayerDepth: SpriteLayerDepth | undefined;
    private ui: GpuFrameUi | undefined;
    private renderScale = MIN_RENDER_SCALE;
    private _framesInFlight = 0;
    private readonly presentedListeners = new Set<() => void>();

    public constructor(
        private readonly device: GpuDevice,
        private readonly context: GpuCanvasContext,
        private readonly canvas: GpuCanvasSurface,
        private readonly format: GPUTextureFormat,
        private readonly release: () => void = releaseNothing,
        private readonly repeatsOrNone?: GpuFrameRepeats,
    ) {
        this.overlay = new GpuOverlayPass(device, format);
    }

    public get framesInFlight(): number {
        return this._framesInFlight;
    }

    public get canvasFormat(): GPUTextureFormat {
        return this.format;
    }

    public get canvasWidthPx(): number {
        return this.canvas.width;
    }

    public get canvasHeightPx(): number {
        return this.canvas.height;
    }

    public onPresented(listener: () => void): () => void {
        const entry = (): void => listener();
        this.presentedListeners.add(entry);
        return () => {
            this.presentedListeners.delete(entry);
        };
    }

    public beginScene(clearRgb: number, sampleCount: number, framebufferWidthPx: number, framebufferHeightPx: number, renderScale: number): GPURenderPassEncoder {
        this.releaseHdrTargets();
        this.sizeCanvas(framebufferWidthPx, framebufferHeightPx, renderScale);
        const canvasView = this.canvasView();
        const targets = this.sceneTargets(this.canvas.width, this.canvas.height, sampleCount, this.format);
        const pass = this.beginScenePass(targets, canvasView, clearColorOf(clearRgb));
        this.sceneDrawn = true;
        return pass;
    }

    public beginHdrScene(
        clearRgb: number, sampleCount: number, framebufferWidthPx: number, framebufferHeightPx: number, renderScale: number, requestedBloomLevels: number,
    ): GPURenderPassEncoder {
        this.sizeCanvas(framebufferWidthPx, framebufferHeightPx, renderScale);
        const widthPx = this.canvas.width, heightPx = this.canvas.height;
        const hdr = this.hdrTargets ??= new GpuHdrTargets(this.device);
        hdr.ensure(widthPx, heightPx, bloomLevelCountFor(requestedBloomLevels, widthPx, heightPx));
        const targets = this.sceneTargets(widthPx, heightPx, sampleCount, HDR_SCENE_FORMAT);
        const pass = this.beginScenePass(targets, hdr.sceneView, linearClearColorOf(clearRgb));
        this.hdrSceneEncoded = true;
        return pass;
    }

    public beginUnderlay(clearRgb: number, framebufferWidthPx: number, framebufferHeightPx: number): GPURenderPassEncoder {
        if (!this.sceneDrawn) this.sizeCanvas(framebufferWidthPx, framebufferHeightPx, this.renderScale);
        const pass = this.currentEncoder().beginRenderPass({
            label: "underlay",
            colorAttachments: [{view: this.canvasView(), clearValue: clearColorOf(clearRgb), loadOp: this.sceneDrawn ? "load" : "clear", storeOp: "store"}],
        });
        this.sceneDrawn = true;
        return pass;
    }

    public composeHdrScene(composer: GpuHdrSceneComposer): void {
        const hdr = this.hdrTargets;
        if (!this.hdrSceneEncoded || hdr === undefined) throw new Error(COMPOSE_WITHOUT_HDR_SCENE);
        composer.compose(this.currentEncoder(), hdr, this.canvasView(), this.format);
        this.sceneDrawn = true;
    }

    public beginSpriteLayer(clearRgb: number, framebufferWidthPx: number, framebufferHeightPx: number, renderScale: number): GPURenderPassEncoder {
        const overScene = this.sceneDrawn;
        if (!overScene) this.sizeCanvas(framebufferWidthPx, framebufferHeightPx, renderScale);
        const canvasView = this.canvasView();
        const depth = this.spriteLayerDepthOfSize(this.canvas.width, this.canvas.height);
        const pass = this.currentEncoder().beginRenderPass({
            label: SPRITE_LAYER_LABEL,
            colorAttachments: [{
                view: canvasView,
                clearValue: clearColorOf(clearRgb),
                loadOp: overScene ? "load" : "clear",
                storeOp: "store",
            }],
            depthStencilAttachment: {
                view: depth.view,
                depthClearValue: SPRITE_LAYER_FAR_DEPTH,
                depthLoadOp: "clear",
                depthStoreOp: "discard",
            },
        });
        this.sceneDrawn = true;
        return pass;
    }

    public drawUi(ui: GpuFrameUi): void {
        this.ui = ui;
    }

    public finish(frame: PixelFrame): GpuFrameFinish {
        const ui = this.ui;
        this.ui = undefined;
        if (frame.widthPx === 0 || frame.heightPx === 0) {
            this.abandonFrame();
            return FRAME_FINISHED;
        }
        if (this.sizeCanvasFor(frame.widthPx, frame.heightPx)) this.abandonFrame();
        const canvasView = this.canvasView();
        const uploadedBytes = this.overlay.upload(frame);
        const encoder = this.currentEncoder();
        const clearValue = clearColorOf(frame.drawnTiles === undefined ? BLACK_RGB : rgbOfPixel(frame.drawnTiles.backgroundPixel));
        let canvasDrawn = this.sceneDrawn;
        if (this.overlay.showsPixels || (ui === undefined && !canvasDrawn)) {
            this.encodeOverlay(encoder, canvasView, clearValue, loadOpOver(canvasDrawn));
            canvasDrawn = true;
        }
        if (ui !== undefined) this.encodeUi(encoder, canvasView, ui, clearValue, loadOpOver(canvasDrawn));
        const submitted = this.submit(encoder, frame);
        this.abandonFrame();
        if (!submitted) return FRAME_REPEATED;
        this.trackSubmittedWork();
        this.stats.recordSubmittedFrame(uploadedBytes);
        return FRAME_FINISHED;
    }

    public forgetPresentedFrame(): void {
        this.repeatsOrNone?.forgetPresentedFrame();
    }

    public dispose(): void {
        this.ui = undefined;
        this.repeatsOrNone?.dispose();
        this.abandonFrame();
        this.destroyTargets();
        this.destroySpriteLayerDepth();
        this.releaseHdrTargets();
        this.overlay.dispose();
        this.release();
    }

    private sizeCanvas(framebufferWidthPx: number, framebufferHeightPx: number, renderScale: number): void {
        this.renderScale = renderScale;
        if (this.sizeCanvasFor(framebufferWidthPx, framebufferHeightPx)) this.abandonFrame();
    }

    private beginScenePass(targets: SceneTargets, resolvedView: GPUTextureView, clearValue: GPUColor): GPURenderPassEncoder {
        const multisampledView = targets.multisampledView;
        return this.currentEncoder().beginRenderPass({
            label: "scene",
            colorAttachments: [{
                view: multisampledView ?? resolvedView,
                resolveTarget: multisampledView === undefined ? undefined : resolvedView,
                clearValue,
                loadOp: "clear",
                storeOp: multisampledView === undefined ? "store" : "discard",
            }],
            depthStencilAttachment: {
                view: targets.depthView,
                depthClearValue: REVERSED_DEPTH_CLEAR,
                depthLoadOp: "clear",
                depthStoreOp: "discard",
            },
        });
    }

    private encodeOverlay(encoder: GPUCommandEncoder, canvasView: GPUTextureView, clearValue: GPUColor, loadOp: GPULoadOp): void {
        const pass = encoder.beginRenderPass({label: OVERLAY_PASS_LABEL, colorAttachments: [{view: canvasView, clearValue, loadOp, storeOp: "store"}]});
        if (this.overlay.showsPixels) this.overlay.draw(pass);
        pass.end();
    }

    private encodeUi(encoder: GPUCommandEncoder, canvasView: GPUTextureView, ui: GpuFrameUi, clearValue: GPUColor, loadOp: GPULoadOp): void {
        const pass = encoder.beginRenderPass({label: UI_PASS_LABEL, colorAttachments: [{view: canvasView, clearValue, loadOp, storeOp: "store"}]});
        ui.encodeUi(pass, this);
        pass.end();
    }

    private submit(encoder: GPUCommandEncoder, frame: PixelFrame): boolean {
        const repeats = this.repeatsOrNone;
        if (repeats === undefined) {
            this.device.queue.submit([encoder.finish()]);
            return true;
        }
        const shape = [this.canvas.width, this.canvas.height, frame.widthPx, frame.heightPx, frame.pixelsPerScreenUnitX, frame.pixelsPerScreenUnitY];
        return repeats.submitUnlessRepeated(encoder, shape, () => this.currentCanvasTexture().createView());
    }

    private releaseHdrTargets(): void {
        this.hdrTargets?.dispose();
        this.hdrTargets = undefined;
    }

    private sizeCanvasFor(framebufferWidthPx: number, framebufferHeightPx: number): boolean {
        const scale = effectiveRenderScale(this.renderScale, framebufferWidthPx, framebufferHeightPx);
        const widthPx = renderTargetPx(framebufferWidthPx, scale), heightPx = renderTargetPx(framebufferHeightPx, scale);
        if (this.canvas.width === widthPx && this.canvas.height === heightPx) return false;
        this.canvas.width = widthPx;
        this.canvas.height = heightPx;
        return true;
    }

    private currentCanvasTexture(): GPUTexture {
        return this.canvasTexture ??= this.context.getCurrentTexture();
    }

    private canvasView(): GPUTextureView {
        return this.repeatsOrNone?.canvasView ?? this.currentCanvasTexture().createView();
    }

    private currentEncoder(): GPUCommandEncoder {
        return this.encoder ??= this.repeatsOrNone?.encoder() ?? this.device.createCommandEncoder(FRAME_ENCODER);
    }

    private abandonFrame(): void {
        this.encoder = undefined;
        this.canvasTexture = undefined;
        this.sceneDrawn = false;
        this.hdrSceneEncoded = false;
    }

    private sceneTargets(widthPx: number, heightPx: number, sampleCount: number, colorFormat: GPUTextureFormat): SceneTargets {
        const current = this.targets;
        if (current !== undefined && current.widthPx === widthPx && current.heightPx === heightPx && current.sampleCount === sampleCount
            && current.colorFormat === colorFormat) return current;
        this.destroyTargets();
        const size = {width: widthPx, height: heightPx};
        const depth = this.device.createTexture({label: "scene depth", size, format: DEPTH_FORMAT, sampleCount, usage: GPU_TEXTURE_USAGE.RENDER_ATTACHMENT});
        const multisampled = sampleCount > SINGLE_SAMPLE_COUNT
            ? this.device.createTexture({label: "scene colour", size, format: colorFormat, sampleCount, usage: GPU_TEXTURE_USAGE.RENDER_ATTACHMENT})
            : undefined;
        const targets: SceneTargets = {
            widthPx, heightPx, sampleCount, colorFormat,
            depth,
            depthView: depth.createView(),
            multisampled,
            multisampledView: multisampled?.createView(),
        };
        this.targets = targets;
        return targets;
    }

    private destroyTargets(): void {
        this.targets?.depth.destroy();
        this.targets?.multisampled?.destroy();
        this.targets = undefined;
    }

    private spriteLayerDepthOfSize(widthPx: number, heightPx: number): SpriteLayerDepth {
        const current = this.spriteLayerDepth;
        if (current !== undefined && current.widthPx === widthPx && current.heightPx === heightPx) return current;
        this.destroySpriteLayerDepth();
        const texture = this.device.createTexture({
            label: SPRITE_LAYER_DEPTH_LABEL,
            size: {width: widthPx, height: heightPx},
            format: DEPTH_FORMAT,
            sampleCount: SINGLE_SAMPLE_COUNT,
            usage: GPU_TEXTURE_USAGE.RENDER_ATTACHMENT,
        });
        const depth: SpriteLayerDepth = {widthPx, heightPx, texture, view: texture.createView()};
        this.spriteLayerDepth = depth;
        return depth;
    }

    private destroySpriteLayerDepth(): void {
        this.spriteLayerDepth?.texture.destroy();
        this.spriteLayerDepth = undefined;
    }

    private trackSubmittedWork(): void {
        this._framesInFlight++;
        void this.device.queue.onSubmittedWorkDone().then(this.releaseSubmittedFrame, this.releaseSubmittedFrame);
    }

    private readonly releaseSubmittedFrame = (): void => {
        this._framesInFlight--;
        for (const listener of this.presentedListeners) listener();
    };
}
