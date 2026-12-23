import type {UiDrawPainter} from "../../engine/ui/node/uiDrawList";
import type {SnappedUiRect} from "../../engine/ui/node/uiSnapping";
import {magnifiedWorldViewPx, UiWorldViewShownFrame, worldViewMagnificationOf} from "../../engine/ui/node/uiWorldView";
import type {ReadonlyUiWorldView} from "../../engine/ui/node/uiWorldView";
import type {UiWorldViewDrawer} from "../../engine/ui/node/uiWorldViewDrawer";
import {isPixelFrame, RGBA_BYTES_PER_PIXEL} from "./pixelFrame";
import type {PixelFramebuffer} from "./pixelFramebuffer";

const UI_DEPTH = -Infinity;
const FRAME_SIZE = 1;
const CHANNEL_MASK = 0xFF;
const GREEN_WORD_SHIFT = 8;
const BLUE_WORD_SHIFT = 16;
const OPAQUE_WORD = 0xFF000000;

function framePixelAt(offsetPx: number, magnification: number, framePx: number): number {
    return Math.min(framePx - 1, Math.floor(offsetPx / magnification));
}

function framePixelsEnd(first: number, offsetPx: number, magnification: number, framePx: number): number {
    return Math.max(first + 1, Math.min(framePx, Math.floor((offsetPx + 1) / magnification)));
}

export class UiWorldViewPixelPainter implements UiDrawPainter<PixelFramebuffer> {
    private _frame: unknown = undefined;
    private _words: Uint32Array | undefined;
    private _frameWidthPx = 0;
    private _frameHeightPx = 0;
    private readonly _shown = new UiWorldViewShownFrame();

    public constructor(public readonly view: ReadonlyUiWorldView, private readonly _drawer: UiWorldViewDrawer) {
    }

    public contentVersion(): number {
        return this._shown.versionOf(this.view);
    }

    public stillShown(area: SnappedUiRect): void {
        const source = this.view.source;
        if (source === undefined) return;
        this._drawer.painted(this.view, area.right - area.left, area.bottom - area.top);
        if (this.wordsOf(source.frame) !== undefined) source.frameShown();
    }

    public paint(framebuffer: PixelFramebuffer, area: SnappedUiRect, clip: SnappedUiRect): void {
        const source = this.view.source;
        if (source === undefined) return;
        this._drawer.painted(this.view, area.right - area.left, area.bottom - area.top);
        const words = this.wordsOf(source.frame);
        if (words === undefined) return;
        const magnification = worldViewMagnificationOf(this.view);
        const left = Math.max(area.left, clip.left), top = Math.max(area.top, clip.top);
        const right = Math.min(area.right, clip.right, area.left + magnifiedWorldViewPx(this._frameWidthPx, magnification));
        const bottom = Math.min(area.bottom, clip.bottom, area.top + magnifiedWorldViewPx(this._frameHeightPx, magnification));
        if (left < right && top < bottom) {
            if (magnification === FRAME_SIZE) this.copyRows(framebuffer, words, area, left, top, right, bottom);
            else if (magnification > FRAME_SIZE) this.copyEnlargedRows(framebuffer, words, area, magnification, left, top, right, bottom);
            else this.averageRows(framebuffer, words, area, magnification, left, top, right, bottom);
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

    private copyEnlargedRows(framebuffer: PixelFramebuffer, words: Uint32Array, area: SnappedUiRect, magnification: number, left: number, top: number, right: number, bottom: number): void {
        const pixels = framebuffer.pixels, depth = framebuffer.depth, stride = framebuffer.widthPx, frameWidth = this._frameWidthPx;
        for (let y = top; y < bottom; y++) {
            const from = framePixelAt(y - area.top, magnification, this._frameHeightPx) * frameWidth, to = y * stride;
            for (let x = left; x < right; x++) pixels[to + x] = words[from + framePixelAt(x - area.left, magnification, frameWidth)];
            depth.fill(UI_DEPTH, to + left, to + right);
        }
    }

    private averageRows(framebuffer: PixelFramebuffer, words: Uint32Array, area: SnappedUiRect, magnification: number, left: number, top: number, right: number, bottom: number): void {
        const pixels = framebuffer.pixels, depth = framebuffer.depth, stride = framebuffer.widthPx;
        for (let y = top; y < bottom; y++) {
            const firstRow = framePixelAt(y - area.top, magnification, this._frameHeightPx), endRow = framePixelsEnd(firstRow, y - area.top, magnification, this._frameHeightPx), to = y * stride;
            for (let x = left; x < right; x++) {
                const firstColumn = framePixelAt(x - area.left, magnification, this._frameWidthPx), endColumn = framePixelsEnd(firstColumn, x - area.left, magnification, this._frameWidthPx);
                pixels[to + x] = this.averageWord(words, firstColumn, firstRow, endColumn, endRow);
            }
            depth.fill(UI_DEPTH, to + left, to + right);
        }
    }

    private averageWord(words: Uint32Array, firstColumn: number, firstRow: number, endColumn: number, endRow: number): number {
        let red = 0, green = 0, blue = 0;
        for (let row = firstRow; row < endRow; row++) {
            for (let column = firstColumn; column < endColumn; column++) {
                const word = words[row * this._frameWidthPx + column];
                red += word & CHANNEL_MASK;
                green += (word >>> GREEN_WORD_SHIFT) & CHANNEL_MASK;
                blue += (word >>> BLUE_WORD_SHIFT) & CHANNEL_MASK;
            }
        }
        const count = (endColumn - firstColumn) * (endRow - firstRow);
        return (OPAQUE_WORD | Math.round(blue / count) << BLUE_WORD_SHIFT | Math.round(green / count) << GREEN_WORD_SHIFT | Math.round(red / count)) >>> 0;
    }
}
