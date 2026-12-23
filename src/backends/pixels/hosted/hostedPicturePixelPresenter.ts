import type {World} from "../../../engine/core";
import {HostedPictureFrames} from "../../../engine/hostedWorlds/hostedPictureFrames";
import type {HostedPicture, HostedPictureRelease} from "../../../engine/hostedWorlds/hostedPictureFrames";
import type {HostedWorldFrames} from "../../../engine/hostedWorlds/hostedWorldFrames";
import {redrawOnResize} from "../../../engine/hostedWorlds/redrawOnResize";
import {FrameRedraw} from "../../../engine/rendering/frameRedraw";
import type {RenderPassCtor} from "../../../engine/rendering/renderPasses";
import type {PixelFrame} from "../pixelFrame";
import type {PixelPresenter, PixelPresenterSize} from "../pixelPresenter";
import {installPixelsBackend} from "../pixelsBackend";

const LEAST_PIXEL_SIZE = 1;

function pixelsOf(rgba: Uint8ClampedArray): Uint32Array {
    return new Uint32Array(rgba.buffer, rgba.byteOffset, rgba.byteLength / Uint32Array.BYTES_PER_ELEMENT);
}

function samePixels(a: Uint8ClampedArray, b: Uint8ClampedArray): boolean {
    const pixelsOfA = pixelsOf(a), pixelsOfB = pixelsOf(b);
    for (let i = 0; i < pixelsOfA.length; i++) if (pixelsOfA[i] !== pixelsOfB[i]) return false;
    return true;
}

export class HostedPicturePixelPresenter implements PixelPresenter {
    private readonly _shown: HostedPictureFrames;
    private _picture: HostedPicture | undefined;

    public constructor(private readonly frames: HostedWorldFrames, onPictureLost: HostedPictureRelease) {
        const {pixelSize} = frames;
        if (!Number.isInteger(pixelSize) || pixelSize < LEAST_PIXEL_SIZE) throw new Error(`pixelSize is a whole number from ${LEAST_PIXEL_SIZE} up, not ${pixelSize}`);
        this._shown = new HostedPictureFrames(frames, () => {
            this._picture = undefined;
            onPictureLost();
        });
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

    public present({rgba, widthPx, heightPx, pixelsPerScreenUnitX, pixelsPerScreenUnitY}: PixelFrame): void {
        const {width, height} = this.frames.size;
        if (widthPx === 0 || heightPx === 0) return;
        if (this._picture?.width !== widthPx || this._picture.height !== heightPx) this._picture = {width: widthPx, height: heightPx, rgba: rgba.slice()};
        else if (!samePixels(this._picture.rgba, rgba)) this._picture.rgba.set(rgba);
        else if (this._shown.shows(this._picture)) return;
        this._shown.show(this._picture, {x: pixelsPerScreenUnitX * width / widthPx, y: pixelsPerScreenUnitY * height / heightPx});
    }

    private childPixels(viewPx: number): number {
        return Math.max(Math.sign(viewPx), Math.round(viewPx / this.frames.pixelSize));
    }
}

export function drawHostedPixels(child: World, frames: HostedWorldFrames, passes: readonly RenderPassCtor[]): void {
    installPixelsBackend(child, new HostedPicturePixelPresenter(frames, () => child.resources.getOrCreate(FrameRedraw).request()), passes);
    redrawOnResize(child, frames);
}
