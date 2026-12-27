import {Resource} from "../../engine/core";
import {SnappedUiRect} from "../../engine/ui/node/uiSnapping";
import type {Color} from "../../engine/rendering/color";
import {CHANNEL_MASK, CHANNEL_MAX} from "../../engine/rendering/packedRgb";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "../../engine/rendering/screenUnits";
import {RGBA_BYTES_PER_PIXEL} from "./pixelFrame";
import {PixelDrawnTiles} from "./pixelDrawnTiles";
import {OPAQUE_ALPHA, OPAQUE_ALPHA_BITS, PIXEL_ALPHA_SHIFT, PIXEL_BLUE_SHIFT, PIXEL_GREEN_SHIFT, PIXEL_RED_SHIFT, PIXEL_RGB_BITS, pixelOfRgb, rgbOfPixel} from "./pixelPacking";
import type {PixelFrame} from "./pixelFrame";
import type {PixelPresenterSize} from "./pixelPresenter";

const ENDIANNESS_PROBE = 1;
const NOT_DRAWN = 0;
const NATIVE_COPY_MIN_PX = 48;
const BACKGROUND_DEPTH = Number.POSITIVE_INFINITY;
const NOT_LITTLE_ENDIAN = "PixelFramebuffer writes RGBA bytes through a Uint32Array view and needs a little-endian platform";

export const FRONTMOST_DEPTH = Number.NEGATIVE_INFINITY;

function backgroundPixelOf(backgroundRgb: Color, backgroundAlpha: number): number {
    return (pixelOfRgb(backgroundRgb) & PIXEL_RGB_BITS) | ((backgroundAlpha & CHANNEL_MASK) << PIXEL_ALPHA_SHIFT);
}

function platformIsLittleEndian(): boolean {
    return new Uint8Array(new Uint32Array([ENDIANNESS_PROBE]).buffer)[0] === ENDIANNESS_PROBE;
}

function mixedChannel(below: number, over: number, shift: number, overWeight: number): number {
    const from = (below >> shift) & CHANNEL_MASK;
    return Math.round(from + (((over >> shift) & CHANNEL_MASK) - from) * overWeight) << shift;
}

function blendedPixel(below: number, over: number, alpha: number): number {
    if (alpha >= 1) return over | OPAQUE_ALPHA_BITS;
    const belowAlpha = (below >>> PIXEL_ALPHA_SHIFT) / CHANNEL_MAX, blendedAlpha = belowAlpha >= 1 ? 1 : alpha + belowAlpha * (1 - alpha), overWeight = alpha / blendedAlpha;
    return (Math.round(blendedAlpha * CHANNEL_MAX) << PIXEL_ALPHA_SHIFT)
        | mixedChannel(below, over, PIXEL_BLUE_SHIFT, overWeight) | mixedChannel(below, over, PIXEL_GREEN_SHIFT, overWeight) | mixedChannel(below, over, PIXEL_RED_SHIFT, overWeight);
}

function copyShortRun(pixels: Int32Array, depths: Float32Array, index: number, depth: number, source: Int32Array, from: number, to: number): void {
    for (let i = from, target = index; i < to; i++, target++) {
        pixels[target] = source[i];
        depths[target] = depth;
    }
}

export class PixelFramebuffer extends Resource {
    private _widthPx = 0;
    private _heightPx = 0;
    private _pixelsPerScreenUnitX = 1;
    private _pixelsPerScreenUnitY = SCREEN_UNIT_HEIGHT_PER_WIDTH;
    private _rgba = new Uint8ClampedArray(0);
    private _pixels = new Uint32Array(0);
    private _signedPixels = new Int32Array(0);
    private _depth = new Float32Array(0);
    private readonly _drawnTiles = new PixelDrawnTiles();
    private readonly _redrawArea = new SnappedUiRect();
    private _redrawsWholeFrame = true;
    private _undrawnPixelOrNone: number | undefined;
    private _nearestDrawnDepth = FRONTMOST_DEPTH;

    public constructor() {
        super();
        if (!platformIsLittleEndian()) throw new Error(NOT_LITTLE_ENDIAN);
    }

    public get widthPx(): number {
        return this._widthPx;
    }

    public get heightPx(): number {
        return this._heightPx;
    }

    public get pixelsPerScreenUnitX(): number {
        return this._pixelsPerScreenUnitX;
    }

    public get pixelsPerScreenUnitY(): number {
        return this._pixelsPerScreenUnitY;
    }

    public get pixels(): Uint32Array {
        return this._pixels;
    }

    public get depth(): Float32Array {
        return this._depth;
    }

    public get drawnTiles(): PixelDrawnTiles {
        return this._drawnTiles;
    }

    public get redrawArea(): SnappedUiRect {
        return this._redrawArea;
    }

    public beginFrame(size: PixelPresenterSize, backgroundRgb: Color, pixelsPerScreenUnitX: number, backgroundAlpha: number = OPAQUE_ALPHA): void {
        this.resize(Math.max(0, size.widthPx | 0), Math.max(0, size.heightPx | 0));
        this._pixelsPerScreenUnitX = pixelsPerScreenUnitX;
        this._pixelsPerScreenUnitY = pixelsPerScreenUnitX * SCREEN_UNIT_HEIGHT_PER_WIDTH;
        const backgroundPixel = backgroundPixelOf(backgroundRgb, backgroundAlpha);
        const redraw = this._redrawArea.set(0, 0, this._widthPx, this._heightPx);
        this.clearToBackground(redraw, backgroundPixel);
        this._drawnTiles.begin(this._widthPx, this._heightPx, backgroundPixel);
        this._undrawnPixelOrNone = backgroundPixel;
        this._nearestDrawnDepth = BACKGROUND_DEPTH;
        this._redrawsWholeFrame = true;
    }

    public beginRedraw(area: SnappedUiRect, backgroundRgb: Color, backgroundAlpha: number = OPAQUE_ALPHA): void {
        const redraw = this._redrawArea.set(area.left, area.top, area.right, area.bottom).clampTo(this._widthPx, this._heightPx);
        this._redrawsWholeFrame = false;
        if (redraw.isEmpty) return;
        const backgroundPixel = backgroundPixelOf(backgroundRgb, backgroundAlpha);
        this.clearToBackground(redraw, backgroundPixel);
        if (backgroundPixel !== this._undrawnPixelOrNone) this._undrawnPixelOrNone = undefined;
        this._drawnTiles.unmarkInside(redraw.left, redraw.top, redraw.right, redraw.bottom);
    }

    public markDrawn(leftPx: number, topPx: number, rightPx: number, bottomPx: number): void {
        this._nearestDrawnDepth = FRONTMOST_DEPTH;
        this._drawnTiles.mark(leftPx, topPx, rightPx, bottomPx);
    }

    public markDrawnAt(depth: number, leftPx: number, topPx: number, rightPx: number, bottomPx: number): void {
        this._nearestDrawnDepth = Math.min(this._nearestDrawnDepth, depth);
        this._drawnTiles.mark(leftPx, topPx, rightPx, bottomPx);
    }

    public get nothingDrawn(): boolean {
        return this._nearestDrawnDepth === BACKGROUND_DEPTH;
    }

    public isInFrontOfEverything(depth: number): boolean {
        return depth <= this._nearestDrawnDepth;
    }

    public rgbAt(x: number, y: number): number {
        return rgbOfPixel(this._pixels[y * this._widthPx + x]);
    }

    public depthAt(x: number, y: number): number {
        return this._depth[y * this._widthPx + x];
    }

    public writeRgb(index: number, depth: number, rgb: Color): void {
        if (this._depth[index] < depth) return;
        this._depth[index] = depth;
        this._pixels[index] = pixelOfRgb(rgb);
    }

    public fillFrontmostRgb(leftPx: number, topPx: number, rightPx: number, bottomPx: number, rgb: Color): void {
        const pixel = pixelOfRgb(rgb), widthPx = this._widthPx, pixels = this._pixels, depth = this._depth;
        for (let y = topPx; y < bottomPx; y++) {
            const rowStart = y * widthPx;
            pixels.fill(pixel, rowStart + leftPx, rowStart + rightPx);
            depth.fill(FRONTMOST_DEPTH, rowStart + leftPx, rowStart + rightPx);
        }
    }

    public blendRgb(index: number, depth: number, rgb: Color, alpha: number): void {
        if (alpha <= 0 || this._depth[index] < depth) return;
        this._depth[index] = depth;
        this._signedPixels[index] = blendedPixel(this._signedPixels[index], pixelOfRgb(rgb), alpha);
    }

    public copyPixels(index: number, depth: number, source: Int32Array, from: number, to: number): void {
        if (to - from < NATIVE_COPY_MIN_PX) {
            copyShortRun(this._signedPixels, this._depth, index, depth, source, from, to);
            return;
        }
        this._signedPixels.set(source.subarray(from, to), index);
        this._depth.fill(depth, index, index + to - from);
    }

    public blendPixels(index: number, depth: number, source: Int32Array, from: number, to: number, opacity: number): void {
        const pixels = this._signedPixels, depths = this._depth, toTarget = index - from;
        for (let i = from; i < to;) {
            const over = source[i], below = pixels[i + toTarget], blended = blendedPixel(below, over, (over >>> PIXEL_ALPHA_SHIFT) / CHANNEL_MAX * opacity);
            do {
                pixels[i + toTarget] = blended;
                depths[i + toTarget] = depth;
                i++;
            } while (i < to && source[i] === over && pixels[i + toTarget] === below);
        }
    }

    public repeatRow(leftPx: number, y: number, rightPx: number, bottomPx: number): void {
        const widthPx = this._widthPx, start = y * widthPx + leftPx, end = y * widthPx + rightPx;
        for (let row = y + 1, target = start + widthPx; row < bottomPx; row++, target += widthPx) {
            this._pixels.copyWithin(target, start, end);
            this._depth.copyWithin(target, start, end);
        }
    }

    public alphaAt(x: number, y: number): number {
        return this._pixels[y * this._widthPx + x] >>> PIXEL_ALPHA_SHIFT;
    }

    public toPixelFrame(): PixelFrame {
        return {
            widthPx: this._widthPx,
            heightPx: this._heightPx,
            rgba: this._rgba,
            pixelsPerScreenUnitX: this._pixelsPerScreenUnitX,
            pixelsPerScreenUnitY: this._pixelsPerScreenUnitY,
            drawnTiles: this._drawnTiles,
            ...(this._redrawsWholeFrame ? {} : {changedArea: this._redrawArea}),
        };
    }

    private clearToBackground(area: SnappedUiRect, backgroundPixel: number): void {
        if (backgroundPixel !== this._undrawnPixelOrNone) {
            this.fillBackground(area.left, area.top, area.right, area.bottom, backgroundPixel);
            return;
        }
        const tiles = this._drawnTiles, drawn = tiles.drawn, columns = tiles.columns, tilePx = tiles.tileSizePx;
        const firstColumn = Math.floor(area.left / tilePx), endColumn = Math.ceil(area.right / tilePx);
        const endRow = Math.ceil(area.bottom / tilePx);
        for (let row = Math.floor(area.top / tilePx); row < endRow; row++) {
            const rowStart = row * columns;
            const top = Math.max(area.top, row * tilePx), bottom = Math.min(area.bottom, (row + 1) * tilePx);
            let column = firstColumn;
            while (column < endColumn) {
                if (drawn[rowStart + column] === NOT_DRAWN) {
                    column++;
                    continue;
                }
                const runStart = column;
                while (column < endColumn && drawn[rowStart + column] !== NOT_DRAWN) column++;
                this.fillBackground(Math.max(area.left, runStart * tilePx), top, Math.min(area.right, column * tilePx), bottom, backgroundPixel);
            }
        }
    }

    private fillBackground(leftPx: number, topPx: number, rightPx: number, bottomPx: number, backgroundPixel: number): void {
        const widthPx = this._widthPx, pixels = this._pixels, depth = this._depth;
        if (leftPx === 0 && rightPx === widthPx) {
            pixels.fill(backgroundPixel, topPx * widthPx, bottomPx * widthPx);
            depth.fill(BACKGROUND_DEPTH, topPx * widthPx, bottomPx * widthPx);
            return;
        }
        for (let y = topPx; y < bottomPx; y++) {
            const rowStart = y * widthPx;
            pixels.fill(backgroundPixel, rowStart + leftPx, rowStart + rightPx);
            depth.fill(BACKGROUND_DEPTH, rowStart + leftPx, rowStart + rightPx);
        }
    }

    private resize(widthPx: number, heightPx: number): void {
        if (widthPx === this._widthPx && heightPx === this._heightPx) return;
        this._undrawnPixelOrNone = undefined;
        this._widthPx = widthPx;
        this._heightPx = heightPx;
        const pixelCount = widthPx * heightPx;
        this._rgba = new Uint8ClampedArray(pixelCount * RGBA_BYTES_PER_PIXEL);
        this._pixels = new Uint32Array(this._rgba.buffer);
        this._signedPixels = new Int32Array(this._rgba.buffer);
        this._depth = new Float32Array(pixelCount);
    }
}
