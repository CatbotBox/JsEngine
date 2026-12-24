import type {World} from "../../engine/core";
import type {HostedWorldFrames} from "../../engine/hostedWorlds/hostedWorldFrames";
import {HostedWorldRendering} from "../../engine/hostedWorlds/hostedWorldRendering";
import type {PixelFrame} from "./pixelFrame";
import type {PixelPresenter, PixelPresenterSize} from "./pixelPresenter";
import {installPixelsBackend} from "./pixelsBackend";

type PixelBytes = PixelFrame["rgba"];

export class HostedPixelPresenter implements PixelPresenter {
    private readonly _spare: PixelBytes[] = [];

    public constructor(private readonly frames: HostedWorldFrames) {
    }

    public size(): PixelPresenterSize {
        return {widthPx: this.frames.size.width, heightPx: this.frames.size.height};
    }

    public onResize(listener: () => void): () => void {
        return this.frames.onResize(listener);
    }

    public start(): void {
    }

    public stop(): void {
    }

    public dispose(): void {
        this._spare.length = 0;
    }

    public present({widthPx, heightPx, rgba, pixelsPerScreenUnitX, pixelsPerScreenUnitY}: PixelFrame): void {
        const kept = this.bytesOfLength(rgba.length);
        kept.set(rgba);
        this.frames.receive({
            frame: {widthPx, heightPx, rgba: kept, pixelsPerScreenUnitX, pixelsPerScreenUnitY},
            screenUnit: {x: pixelsPerScreenUnitX, y: pixelsPerScreenUnitY},
            release: () => this._spare.push(kept),
        });
    }

    private bytesOfLength(length: number): PixelBytes {
        const spare = this._spare.pop();
        if (spare?.length === length) return spare;
        this._spare.length = 0;
        return new Uint8ClampedArray(length);
    }
}

export function provideHostedPixels(world: World): void {
    world.resources.insert(new HostedWorldRendering("pixels", (child, frames, passes) => installPixelsBackend(child, new HostedPixelPresenter(frames), passes)));
}
