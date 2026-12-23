import {BLUE_SUM_MASK, GREEN_SUM_MASK, GREEN_SUM_SHIFT, RED_SUM_SHIFT, UNCOVERED_COUNT_SHIFT} from "../../../engine/rendering/3d/software";
import type {RasterTarget, SampleSums, SubsampleLayers} from "../../../engine/rendering/3d/software";
import {CHANNEL_MASK, CHANNEL_MAX} from "../../../engine/rendering/packedRgb";
import type {PixelFramebuffer} from "../pixelFramebuffer";
import {pixelOfChannels, PIXEL_BLUE_SHIFT, PIXEL_GREEN_SHIFT} from "../pixelPacking";

const MIN_FRAMEBUFFER_PIXELS_PER_RASTER_PIXEL = 1;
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

    public composite({width, height, supersampleX, supersampleY, sums}: SubsampleLayers): void {
        const framebuffer = this.framebuffer, {widthPx, heightPx} = framebuffer, blockPx = this.framebufferPixelsPerRasterPixel, {nearestDepth} = sums;
        const averages = this.averagesFor(supersampleX * supersampleY), nothingBehind = framebuffer.nothingDrawn;
        for (let row = 0, top = 0; row < height && top < heightPx; row++, top += blockPx) {
            const rowStart = row * width;
            let first = rowStart, end = rowStart + width;
            while (first < end && nearestDepth[first] === Number.POSITIVE_INFINITY) first++;
            if (first === end) continue;
            while (nearestDepth[end - 1] === Number.POSITIVE_INFINITY) end--;

            const left = (first - rowStart) * blockPx, right = Math.min(widthPx, (end - rowStart) * blockPx), bottom = Math.min(heightPx, top + blockPx);
            this.blendRow(sums, first, averages, top, left, right);
            if (nothingBehind) framebuffer.repeatRow(left, top, right, bottom);
            else for (let y = top + 1; y < bottom; y++) this.blendRow(sums, first, averages, y, left, right);
            framebuffer.markDrawn(left, top, right, bottom);
        }
    }

    private blendRow({nearestDepth, redAndBlue, greenAndUncovered}: SampleSums, firstSum: number, averages: Uint8Array, y: number, leftPx: number, rightPx: number): void {
        const {widthPx, pixels, depth: depths} = this.framebuffer, blockPx = this.framebufferPixelsPerRasterPixel, rowEnd = y * widthPx + rightPx;
        for (let left = y * widthPx + leftPx, sum = firstSum; left < rowEnd; left += blockPx, sum++) {
            const depth = nearestDepth[sum];
            if (depth === Number.POSITIVE_INFINITY) continue;
            const redAndBlueSum = redAndBlue[sum], greenAndUncoveredSum = greenAndUncovered[sum], uncovered = greenAndUncoveredSum >> UNCOVERED_COUNT_SHIFT;
            const red = redAndBlueSum >> RED_SUM_SHIFT, green = (greenAndUncoveredSum >> GREEN_SUM_SHIFT) & GREEN_SUM_MASK, blue = redAndBlueSum & BLUE_SUM_MASK;
            const right = Math.min(rowEnd, left + blockPx);
            if (uncovered === NOTHING) {
                const pixel = pixelOfChannels(averages[red], averages[green], averages[blue]);
                for (let i = left; i < right; i++) {
                    if (depths[i] < depth) continue;
                    depths[i] = depth;
                    pixels[i] = pixel;
                }
                continue;
            }
            for (let i = left; i < right; i++) {
                if (depths[i] < depth) continue;
                const behind = pixels[i];
                depths[i] = depth;
                pixels[i] = pixelOfChannels(
                    averages[red + (behind & CHANNEL_MASK) * uncovered],
                    averages[green + ((behind >> PIXEL_GREEN_SHIFT) & CHANNEL_MASK) * uncovered],
                    averages[blue + ((behind >> PIXEL_BLUE_SHIFT) & CHANNEL_MASK) * uncovered],
                );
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
