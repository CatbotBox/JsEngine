import type {World} from "../../../engine/core";
import {context2dOf, HostedCanvasFrames, newOffscreenCanvas} from "../../../engine/hostedWorlds/hostedCanvasFrames";
import type {OffscreenCanvasFactory} from "../../../engine/hostedWorlds/hostedCanvasFrames";
import type {HostedWorldFrames} from "../../../engine/hostedWorlds/hostedWorldFrames";
import {FrameRedraw} from "../../../engine/rendering/frameRedraw";
import type {RenderPassCtor} from "../../../engine/rendering/renderPasses";
import type {PixelFrame} from "../pixelFrame";
import type {PixelPresenter, PixelPresenterSize} from "../pixelPresenter";
import {installPixelsBackend} from "../pixelsBackend";
import {CanvasPixelPresenter} from "./canvasPixelPresenter";

const LEAST_PIXEL_SIZE = 1;

export class HostedCanvasPixelPresenter implements PixelPresenter {
    private readonly _pixels: CanvasPixelPresenter<ImageData>;
    private readonly _shown: HostedCanvasFrames;

    public constructor(private readonly frames: HostedWorldFrames, createCanvas: OffscreenCanvasFactory = newOffscreenCanvas) {
        const {pixelSize} = frames;
        if (!Number.isInteger(pixelSize) || pixelSize < LEAST_PIXEL_SIZE) throw new Error(`pixelSize is a whole number from ${LEAST_PIXEL_SIZE} up, not ${pixelSize}`);
        const canvas = createCanvas();
        this._pixels = new CanvasPixelPresenter({canvas, context: context2dOf(canvas)});
        this._shown = new HostedCanvasFrames(frames, canvas);
    }

    public size(): PixelPresenterSize {
        const {width, height} = this.frames.size;
        return {widthPx: this.childPixels(width), heightPx: this.childPixels(height)};
    }

    public onResize(listener: () => void): () => void {
        return this.frames.onResize(listener);
    }

    public start(): void {
    }

    public stop(): void {
    }

    public present(frame: PixelFrame): void {
        const {width, height} = this.frames.size, {widthPx, heightPx, pixelsPerScreenUnitX, pixelsPerScreenUnitY} = frame;
        this._pixels.resize(widthPx, heightPx);
        this._pixels.present(frame);
        this._shown.show({x: pixelsPerScreenUnitX * width / widthPx, y: pixelsPerScreenUnitY * height / heightPx});
    }

    private childPixels(viewPx: number): number {
        return Math.max(Math.sign(viewPx), Math.round(viewPx / this.frames.pixelSize));
    }
}

export function drawHostedPixels(child: World, frames: HostedWorldFrames, passes: readonly RenderPassCtor[], createCanvas?: OffscreenCanvasFactory): void {
    installPixelsBackend(child, new HostedCanvasPixelPresenter(frames, createCanvas), passes);
    frames.onResize(() => child.resources.getOrCreate(FrameRedraw).request());
}
