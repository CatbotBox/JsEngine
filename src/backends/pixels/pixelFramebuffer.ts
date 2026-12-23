import {Resource} from "../../engine/core";
import {SnappedUiRect} from "../../engine/ui/node/uiSnapping";
import {CHANNEL_MASK, CHANNEL_MAX, clampToByte} from "../../engine/rendering/packedRgb";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "../../engine/rendering/screenUnits";
import {RGBA_BYTES_PER_PIXEL} from "./pixelFrame";
import {PixelDrawnTiles} from "./pixelDrawnTiles";
import {mixRgb, OPAQUE_ALPHA, PIXEL_ALPHA_SHIFT, PIXEL_RGB_BITS, pixelOfRgb, rgbOfPixel} from "./pixelPacking";
import type {PixelFrame} from "./pixelFrame";
import type {PixelPresenterSize} from "./pixelPresenter";

const ENDIANNESS_PROBE = 1;
const NOT_DRAWN = 0;
const BACKGROUND_DEPTH = Number.POSITIVE_INFINITY;
const NOT_LITTLE_ENDIAN = "PixelFramebuffer writes RGBA bytes through a Uint32Array view and needs a little-endian platform";

export const FRONTMOST_DEPTH = Number.NEGATIVE_INFINITY;

function backgroundPixelOf(backgroundRgb: number, backgroundAlpha: number): number {
    return (pixelOfRgb(backgroundRgb) & PIXEL_RGB_BITS) | ((backgroundAlpha & CHANNEL_MASK) << PIXEL_ALPHA_SHIFT);
}

function platformIsLittleEndian(): boolean {
    return new Uint8Array(new Uint32Array([ENDIANNESS_PROBE]).buffer)[0] === ENDIANNESS_PROBE;
}

export class PixelFramebuffer extends Resource {
    private _widthPx = 0;
    private _heightPx = 0;
    private _pixelsPerScreenUnitX = 1;
    private _pixelsPerScreenUnitY = SCREEN_UNIT_HEIGHT_PER_WIDTH;
    private _rgba = new Uint8ClampedArray(0);
    private _pixels = new Uint32Array(0);
    private _depth = new Float32Array(0);
    private readonly _drawnTiles = new PixelDrawnTiles();
    private readonly _redrawArea = new SnappedUiRect();
    private _redrawsWholeFrame = true;
    private _undrawnPixelOrNone: number | undefined;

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

    public beginFrame(size: PixelPresenterSize, backgroundRgb: number, pixelsPerScreenUnitX: number, backgroundAlpha: number = OPAQUE_ALPHA): void {
        this.resize(Math.max(0, size.widthPx | 0), Math.max(0, size.heightPx | 0));
        this._pixelsPerScreenUnitX = pixelsPerScreenUnitX;
        this._pixelsPerScreenUnitY = pixelsPerScreenUnitX * SCREEN_UNIT_HEIGHT_PER_WIDTH;
        const backgroundPixel = backgroundPixelOf(backgroundRgb, backgroundAlpha);
        const redraw = this._redrawArea.set(0, 0, this._widthPx, this._heightPx);
        this.clearToBackground(redraw, backgroundPixel);
        this._drawnTiles.begin(this._widthPx, this._heightPx, backgroundPixel);
        this._undrawnPixelOrNone = backgroundPixel;
        this._redrawsWholeFrame = true;
    }

    public beginRedraw(area: SnappedUiRect, backgroundRgb: number, backgroundAlpha: number = OPAQUE_ALPHA): void {
        const redraw = this._redrawArea.set(area.left, area.top, area.right, area.bottom).clampTo(this._widthPx, this._heightPx);
        this._redrawsWholeFrame = false;
        if (redraw.isEmpty) return;
        const backgroundPixel = backgroundPixelOf(backgroundRgb, backgroundAlpha);
        this.clearToBackground(redraw, backgroundPixel);
        if (backgroundPixel !== this._undrawnPixelOrNone) this._undrawnPixelOrNone = undefined;
        this._drawnTiles.unmarkInside(redraw.left, redraw.top, redraw.right, redraw.bottom);
    }

    public markDrawn(leftPx: number, topPx: number, rightPx: number, bottomPx: number): void {
        this._drawnTiles.mark(leftPx, topPx, rightPx, bottomPx);
    }

    public markAllDrawn(): void {
        this._drawnTiles.markAll();
    }

    public rgbAt(x: number, y: number): number {
        return rgbOfPixel(this._pixels[y * this._widthPx + x]);
    }

    public depthAt(x: number, y: number): number {
        return this._depth[y * this._widthPx + x];
    }

    public writeRgb(index: number, depth: number, rgb: number): void {
        if (this._depth[index] < depth) return;
        this._depth[index] = depth;
        this._pixels[index] = pixelOfRgb(rgb);
    }

    public fillFrontmostRgb(leftPx: number, topPx: number, rightPx: number, bottomPx: number, rgb: number): void {
        const pixel = pixelOfRgb(rgb), widthPx = this._widthPx, pixels = this._pixels, depth = this._depth;
        for (let y = topPx; y < bottomPx; y++) {
            const rowStart = y * widthPx;
            pixels.fill(pixel, rowStart + leftPx, rowStart + rightPx);
            depth.fill(FRONTMOST_DEPTH, rowStart + leftPx, rowStart + rightPx);
        }
    }

    public blendRgb(index: number, depth: number, rgb: number, alpha: number): void {
        if (alpha <= 0 || this._depth[index] < depth) return;
        this._depth[index] = depth;
        const below = this._pixels[index];
        const belowAlpha = (below >>> PIXEL_ALPHA_SHIFT) / CHANNEL_MAX;
        if (alpha >= 1 || belowAlpha >= 1) {
            this._pixels[index] = pixelOfRgb(alpha >= 1 ? rgb : mixRgb(rgbOfPixel(below), rgb, alpha));
            return;
        }
        const blendedAlpha = alpha + belowAlpha * (1 - alpha);
        const blendedRgb = mixRgb(rgbOfPixel(below), rgb, alpha / blendedAlpha);
        this._pixels[index] = (pixelOfRgb(blendedRgb) & PIXEL_RGB_BITS) | (clampToByte(blendedAlpha * CHANNEL_MAX) << PIXEL_ALPHA_SHIFT);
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
        this._depth = new Float32Array(pixelCount);
    }
}
