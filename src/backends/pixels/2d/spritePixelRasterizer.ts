import {WHITE_RGB} from "../../../engine/rendering/packedRgb";
import type {PixelFramebuffer} from "../pixelFramebuffer";
import {SpriteSourceRow} from "./spriteSourceRow";

const NO_LOADED_SOURCE_ROW = -1;

export interface SpritePixelRasterizerConfig {
    maxDepthFade: number;
}

export interface SpritePixelSource {
    readonly sizeX: number;
    readonly sizeY: number;
    readonly rgba: Uint8Array;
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

    public beginFrame(framebuffer: PixelFramebuffer, config: SpritePixelRasterizerConfig): void {
        this.framebuffer = framebuffer;
        this.config = config;
    }

    public blitSprite(
        image: SpritePixelSource, xPx: number, yPx: number, destinationWidthPx: number, destinationHeightPx: number,
        depth: number, tint: number = WHITE_RGB, opacity: number = 1, clip: SpritePixelClip = UNCLIPPED,
    ): void {
        if (opacity <= 0) return;
        const {sizeX, sizeY, rgba} = image;
        if (sizeX === 0 || sizeY === 0 || destinationWidthPx <= 0 || destinationHeightPx <= 0) return;

        const framebuffer = this.framebuffer;
        const framebufferWidthPx = framebuffer.widthPx;
        const left = Math.max(0, xPx, clip.left), right = Math.min(framebufferWidthPx, xPx + destinationWidthPx, clip.right);
        const top = Math.max(0, yPx, clip.top), bottom = Math.min(framebuffer.heightPx, yPx + destinationHeightPx, clip.bottom);
        if (left >= right || top >= bottom) return;
        framebuffer.markDrawn(left, top, right, bottom);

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
                    framebuffer.blendRgb(index, depth, rowRgb[column], alpha);
                    continue;
                }
                if (depths[index] < depth) continue;
                depths[index] = depth;
                pixels[index] = rowPixels[column];
            }
        }
    }
}
