import type {UiDrawPainter} from "../../engine/ui/node/uiDrawList";
import type {SnappedUiRect} from "../../engine/ui/node/uiSnapping";
import {UiWorldViewShownFrame, UNSCALED_WORLD_VIEW, worldViewPixelScaleOf} from "../../engine/ui/node/uiWorldView";
import type {ReadonlyUiWorldView} from "../../engine/ui/node/uiWorldView";
import type {UiWorldViewDrawer} from "../../engine/ui/node/uiWorldViewDrawer";
import {isPixelFrame, RGBA_BYTES_PER_PIXEL} from "./pixelFrame";
import type {PixelFramebuffer} from "./pixelFramebuffer";

const UI_DEPTH = -Infinity;

export class UiWorldViewPixelPainter implements UiDrawPainter<PixelFramebuffer> {
    private _frame: unknown = undefined;
    private _words: Uint32Array | undefined;
    private _frameWidthPx = 0;
    private _frameHeightPx = 0;
    private readonly _shown = new UiWorldViewShownFrame();

    public constructor(private readonly _view: ReadonlyUiWorldView, private readonly _drawer: UiWorldViewDrawer) {
    }

    public contentVersion(): number {
        return this._shown.versionOf(this._view);
    }

    public stillShown(area: SnappedUiRect): void {
        const source = this._view.source;
        if (source === undefined) return;
        this._drawer.painted(this._view, area.right - area.left, area.bottom - area.top);
        if (this.wordsOf(source.frame) !== undefined) source.frameShown();
    }

    public paint(framebuffer: PixelFramebuffer, area: SnappedUiRect, clip: SnappedUiRect): void {
        const source = this._view.source;
        if (source === undefined) return;
        this._drawer.painted(this._view, area.right - area.left, area.bottom - area.top);
        const words = this.wordsOf(source.frame);
        if (words === undefined) return;
        const scale = worldViewPixelScaleOf(this._view);
        const left = Math.max(area.left, clip.left), top = Math.max(area.top, clip.top);
        const right = Math.min(area.right, clip.right, area.left + this._frameWidthPx * scale);
        const bottom = Math.min(area.bottom, clip.bottom, area.top + this._frameHeightPx * scale);
        if (left < right && top < bottom) {
            if (scale === UNSCALED_WORLD_VIEW) this.copyRows(framebuffer, words, area, left, top, right, bottom);
            else this.copyScaledRows(framebuffer, words, area, scale, left, top, right, bottom);
            framebuffer.markDrawn(left, top, right, bottom);
        }
        source.frameShown();
    }

    private wordsOf(frame: unknown): Uint32Array | undefined {
        if (frame === this._frame) return this._words;
        this._frame = frame;
        this._words = undefined;
        if (!isPixelFrame(frame) || frame.rgba.byteOffset % RGBA_BYTES_PER_PIXEL !== 0) return undefined;
        this._frameWidthPx = frame.widthPx;
        this._frameHeightPx = frame.heightPx;
        this._words = new Uint32Array(frame.rgba.buffer, frame.rgba.byteOffset, frame.widthPx * frame.heightPx);
        return this._words;
    }

    private copyRows(framebuffer: PixelFramebuffer, words: Uint32Array, area: SnappedUiRect, left: number, top: number, right: number, bottom: number): void {
        const pixels = framebuffer.pixels, depth = framebuffer.depth, stride = framebuffer.widthPx;
        const frameWidth = this._frameWidthPx, columns = right - left, firstColumn = left - area.left;
        for (let y = top; y < bottom; y++) {
            const from = (y - area.top) * frameWidth + firstColumn, to = y * stride + left;
            pixels.set(words.subarray(from, from + columns), to);
            depth.fill(UI_DEPTH, to, to + columns);
        }
    }

    private copyScaledRows(framebuffer: PixelFramebuffer, words: Uint32Array, area: SnappedUiRect, scale: number, left: number, top: number, right: number, bottom: number): void {
        const pixels = framebuffer.pixels, depth = framebuffer.depth, stride = framebuffer.widthPx, frameWidth = this._frameWidthPx;
        for (let y = top; y < bottom; y++) {
            const from = Math.floor((y - area.top) / scale) * frameWidth, to = y * stride;
            for (let x = left; x < right; x++) pixels[to + x] = words[from + Math.floor((x - area.left) / scale)];
            depth.fill(UI_DEPTH, to + left, to + right);
        }
    }
}
