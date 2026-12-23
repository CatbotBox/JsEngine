import type {RasterTarget, SubsampleLayers} from "../../../engine/rendering/3d/software";
import {CHANNEL_MASK, CHANNEL_MAX} from "../../../engine/rendering/packedRgb";
import type {PixelFramebuffer} from "../pixelFramebuffer";
import {pixelOfChannels, PIXEL_BLUE_SHIFT, PIXEL_GREEN_SHIFT} from "../pixelPacking";

const MIN_FRAMEBUFFER_PIXELS_PER_RASTER_PIXEL = 1;
const RED_AND_BLUE = 0xff00ff;
const GREEN = 0x00ff00;
const RED_SUM_SHIFT = 16;
const BLUE_SUM_MASK = 0xffff;
const GREEN_SUM_SHIFT = 8;
const NOTHING = 0;

function averagesOf(sampleCount: number): Uint8Array {
    return Uint8Array.from({length: sampleCount * CHANNEL_MAX + 1}, (_, sum) => Math.round(sum / sampleCount));
}

export class PixelResolveTarget implements RasterTarget {
    private framebuffer!: PixelFramebuffer;
    private framebufferPixelsPerRasterPixel = MIN_FRAMEBUFFER_PIXELS_PER_RASTER_PIXEL;
    private averagedSamples = NOTHING;
    private averages: Uint8Array = new Uint8Array(NOTHING);

    public begin(framebuffer: PixelFramebuffer, framebufferPixelsPerRasterPixel: number): void {
        this.framebuffer = framebuffer;
        this.framebufferPixelsPerRasterPixel = Math.max(MIN_FRAMEBUFFER_PIXELS_PER_RASTER_PIXEL, Math.floor(framebufferPixelsPerRasterPixel));
    }

    public composite(layers: SubsampleLayers): void {
        const {width, height, supersampleX: sx, supersampleY: sy, rowsPerCell, rasterWidth, depth: sampleDepths, color: sampleColors} = layers;
        const sampleCount = sx * sy, averages = this.averagesFor(sampleCount), framebuffer = this.framebuffer, blockPx = this.framebufferPixelsPerRasterPixel;
        const framebufferWidthPx = framebuffer.widthPx, framebufferHeightPx = framebuffer.heightPx, pixels = framebuffer.pixels, depths = framebuffer.depth;
        const nextSampleRow = rasterWidth - sx;
        framebuffer.markAllDrawn();

        for (let rasterY = 0; rasterY < height; rasterY++) {
            const top = rasterY * blockPx;
            if (top >= framebufferHeightPx) break;
            const bottom = Math.min(framebufferHeightPx, top + blockPx), rowBase = rasterY * rowsPerCell * rasterWidth;
            for (let rasterX = 0; rasterX < width; rasterX++) {
                const left = rasterX * blockPx;
                if (left >= framebufferWidthPx) break;

                let minDepth = Number.POSITIVE_INFINITY, redAndBlue = NOTHING, green = NOTHING, uncovered = NOTHING, sample = rowBase + rasterX * sx;
                for (let row = 0; row < sy; row++, sample += nextSampleRow) {
                    for (let column = 0; column < sx; column++, sample++) {
                        const depth = sampleDepths[sample];
                        if (depth === Number.POSITIVE_INFINITY) {
                            uncovered++;
                            continue;
                        }
                        if (depth < minDepth) minDepth = depth;
                        const color = sampleColors[sample];
                        redAndBlue += color & RED_AND_BLUE;
                        green += color & GREEN;
                    }
                }
                if (uncovered === sampleCount) continue;

                const red = redAndBlue >> RED_SUM_SHIFT, blue = redAndBlue & BLUE_SUM_MASK, greenSum = green >> GREEN_SUM_SHIFT;
                const right = Math.min(framebufferWidthPx, left + blockPx);
                if (uncovered === NOTHING) {
                    const pixel = pixelOfChannels(averages[red], averages[greenSum], averages[blue]);
                    for (let y = top; y < bottom; y++) {
                        for (let i = y * framebufferWidthPx + left, end = y * framebufferWidthPx + right; i < end; i++) {
                            if (depths[i] < minDepth) continue;
                            depths[i] = minDepth;
                            pixels[i] = pixel;
                        }
                    }
                    continue;
                }
                for (let y = top; y < bottom; y++) {
                    for (let i = y * framebufferWidthPx + left, end = y * framebufferWidthPx + right; i < end; i++) {
                        if (depths[i] < minDepth) continue;
                        const behind = pixels[i];
                        depths[i] = minDepth;
                        pixels[i] = pixelOfChannels(
                            averages[red + (behind & CHANNEL_MASK) * uncovered],
                            averages[greenSum + ((behind >> PIXEL_GREEN_SHIFT) & CHANNEL_MASK) * uncovered],
                            averages[blue + ((behind >> PIXEL_BLUE_SHIFT) & CHANNEL_MASK) * uncovered],
                        );
                    }
                }
            }
        }
    }

    private averagesFor(sampleCount: number): Uint8Array {
        if (sampleCount !== this.averagedSamples) {
            this.averagedSamples = sampleCount;
            this.averages = averagesOf(sampleCount);
        }
        return this.averages;
    }
}
