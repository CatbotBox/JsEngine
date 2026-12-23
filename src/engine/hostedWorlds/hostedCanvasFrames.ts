import type {HostedWorldFrames, HostedWorldScreenUnit} from "./hostedWorldFrames";

const FIRST_CANVAS_PX = 1;
const RELEASED_CANVAS_PX = 0;

export interface HostedCanvasFrame {
    readonly bitmap: OffscreenCanvas;
    readonly widthPx: number;
    readonly heightPx: number;
}

export type OffscreenCanvasFactory = () => OffscreenCanvas;

export function newOffscreenCanvas(): OffscreenCanvas {
    return new OffscreenCanvas(FIRST_CANVAS_PX, FIRST_CANVAS_PX);
}

export function context2dOf(canvas: OffscreenCanvas): OffscreenCanvasRenderingContext2D {
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("an OffscreenCanvas gave no 2d context to draw the hosted world on");
    return context;
}

export class HostedCanvasFrames {
    private _newest: HostedCanvasFrame | undefined;

    public constructor(private readonly frames: HostedWorldFrames, private readonly canvas: OffscreenCanvas, private readonly otherCanvases: readonly OffscreenCanvas[] = []) {
    }

    public show(screenUnit: HostedWorldScreenUnit): void {
        const {width: widthPx, height: heightPx} = this.frames.size;
        const frame: HostedCanvasFrame = {bitmap: this.canvas, widthPx, heightPx};
        this._newest = frame;
        this.frames.receive({frame, screenUnit, release: () => this.release(frame)});
    }

    private release(frame: HostedCanvasFrame): void {
        if (frame !== this._newest) return;
        this._newest = undefined;
        for (const canvas of [this.canvas, ...this.otherCanvases]) canvas.width = canvas.height = RELEASED_CANVAS_PX;
    }
}
