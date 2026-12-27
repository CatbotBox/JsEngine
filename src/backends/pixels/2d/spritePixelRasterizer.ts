import {Color} from "../../../engine/rendering/color";
import type {PixelFramebuffer} from "../pixelFramebuffer";
import {RUN_END, RUN_FIELDS, RUN_KIND, RUN_START, SOLID} from "./readyPicture";
import type {ReadyPicture, SpritePixelSource} from "./readyPicture";
import type {ReadyPictures} from "./readyPictures";
import {SpriteSourceRow} from "./spriteSourceRow";

export type {SpritePixelSource} from "./readyPicture";

const NO_LOADED_SOURCE_ROW = -1;
const ONE_COLUMN = 1;

export interface SpritePixelRasterizerConfig {
    maxDepthFade: number;
}

export interface SpritePixelClip {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
}

const UNCLIPPED: SpritePixelClip = {left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity};

export function spritePixelsToPx(spritePixels: number, pxPerSpritePixel: number): number {
    return Math.round(spritePixels * pxPerSpritePixel);
}

export class SpritePixelRasterizer {
    private framebuffer!: PixelFramebuffer;
    private config!: SpritePixelRasterizerConfig;
    private sourceColumns = new Int32Array(0);
    private readonly sourceRow = new SpriteSourceRow();
    private readyPictures: ReadyPictures | undefined;

    public beginFrame(framebuffer: PixelFramebuffer, config: SpritePixelRasterizerConfig, readyPictures?: ReadyPictures): void {
        this.framebuffer = framebuffer;
        this.config = config;
        this.readyPictures = config.maxDepthFade === Number.POSITIVE_INFINITY ? readyPictures : undefined;
    }

    public blitSprite(
        image: SpritePixelSource, xPx: number, yPx: number, destinationWidthPx: number, destinationHeightPx: number,
        depth: number, tint: Color = Color.WHITE, opacity: number = 1, clip: SpritePixelClip = UNCLIPPED,
    ): void {
        if (opacity <= 0) return;
        const {sizeX, sizeY, rgba} = image;
        if (sizeX === 0 || sizeY === 0 || destinationWidthPx <= 0 || destinationHeightPx <= 0) return;

        const framebuffer = this.framebuffer;
        const framebufferWidthPx = framebuffer.widthPx;
        const left = Math.max(0, xPx, clip.left), right = Math.min(framebufferWidthPx, xPx + destinationWidthPx, clip.right);
        const top = Math.max(0, yPx, clip.top), bottom = Math.min(framebuffer.heightPx, yPx + destinationHeightPx, clip.bottom);
        if (left >= right || top >= bottom) return;
        const inFront = framebuffer.isInFrontOfEverything(depth);
        framebuffer.markDrawnAt(depth, left, top, right, bottom);
        const ready = inFront && sizeX > ONE_COLUMN && Number.isInteger(xPx) && Number.isInteger(yPx) ? this.readyPictures?.pictureOrUndefined(image, destinationWidthPx, tint) : undefined;
        if (ready !== undefined) {
            this.blitReady(ready, xPx, yPx, destinationHeightPx, left, top, right, bottom, depth, opacity);
            return;
        }

        const spanPx = Math.ceil(right - left);
        if (this.sourceColumns.length < spanPx) this.sourceColumns = new Int32Array(spanPx);
        const sourceColumns = this.sourceColumns;
        for (let i = 0; i < spanPx; i++) sourceColumns[i] = Math.floor((left + i - xPx) * sizeX / destinationWidthPx);
        const firstColumn = sourceColumns[0], lastColumn = sourceColumns[spanPx - 1];

        const row = this.sourceRow;
        row.begin(sizeX, tint, opacity, depth, this.config.maxDepthFade);
        const pixels = framebuffer.pixels, depths = framebuffer.depth;
        let loadedSourceRow = NO_LOADED_SOURCE_ROW;

        for (let y = top; y < bottom; y++) {
            const sourceRow = Math.floor((y - yPx) * sizeY / destinationHeightPx);
            if (sourceRow !== loadedSourceRow) {
                loadedSourceRow = sourceRow;
                row.load(rgba, sourceRow * sizeX, firstColumn, lastColumn);
            }
            const rowAlpha = row.alpha, rowPixels = row.pixels, rowRgb = row.rgb;
            const rowStart = y * framebufferWidthPx + left;
            if (firstColumn === lastColumn && rowAlpha[firstColumn] >= 1) {
                const pixel = rowPixels[firstColumn];
                for (let i = 0; i < spanPx; i++) {
                    const index = rowStart + i;
                    if (depths[index] < depth) continue;
                    depths[index] = depth;
                    pixels[index] = pixel;
                }
                continue;
            }
            for (let i = 0; i < spanPx; i++) {
                const column = sourceColumns[i];
                const alpha = rowAlpha[column];
                if (alpha <= 0) continue;
                const index = rowStart + i;
                if (alpha < 1) {
                    framebuffer.blendRgb(index, depth, rowRgb[column] as Color, alpha);
                    continue;
                }
                if (depths[index] < depth) continue;
                depths[index] = depth;
                pixels[index] = rowPixels[column];
            }
        }
    }

    private blitReady(picture: ReadyPicture, xPx: number, yPx: number, destinationHeightPx: number, left: number, top: number, right: number, bottom: number, depth: number, opacity: number): void {
        const {pixels, runs, firstRunOfRow, widthPx, rows} = picture, framebuffer = this.framebuffer, framebufferWidthPx = framebuffer.widthPx;
        const firstColumn = left - xPx, endColumn = right - xPx;
        for (let y = top; y < bottom; y++) {
            const row = Math.floor((y - yPx) * rows / destinationHeightPx), from = row * widthPx, to = y * framebufferWidthPx + xPx, endRun = firstRunOfRow[row + 1];
            for (let run = firstRunOfRow[row]; run < endRun; run += RUN_FIELDS) {
                const start = Math.max(firstColumn, runs[run + RUN_START]), end = Math.min(endColumn, runs[run + RUN_END]);
                if (start >= end) continue;
                if (opacity >= 1 && runs[run + RUN_KIND] === SOLID) framebuffer.copyPixels(to + start, depth, pixels, from + start, from + end);
                else framebuffer.blendPixels(to + start, depth, pixels, from + start, from + end, opacity);
            }
        }
    }
}
