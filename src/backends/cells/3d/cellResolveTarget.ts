import {ScreenBuffer} from "../screenBuffer";
import {Color} from "../../../engine/rendering/color";
import {BLUE_SUM_MASK, GREEN_SUM_MASK, GREEN_SUM_SHIFT, RED_SUM_SHIFT, UNCOVERED_COUNT_SHIFT} from "../../../engine/rendering/3d/software";
import type {RasterTarget, SubsampleLayers} from "../../../engine/rendering/3d/software";
import {CHANNEL_MASK, GREEN_SHIFT, PACKED_RGB_MASK, RED_SHIFT} from "../../../engine/rendering/packedRgb";

const WHOLE_CELL = {first: 0, step: 1}, TOP_HALVES = {first: 0, step: 2}, BOTTOM_HALVES = {first: 1, step: 2};

export interface CellResolveConfig {
    colorQuantMask: number;
    backgroundColor?: Color;
}

export class CellResolveTarget implements RasterTarget {
    private screenBuffer!: ScreenBuffer;
    private config!: CellResolveConfig;

    private resolveDepth = new Float32Array(0);
    private resolveColor = new Int32Array(0);
    private resolveDepthBottom = new Float32Array(0);
    private resolveColorBottom = new Int32Array(0);

    public begin(screenBuffer: ScreenBuffer, config: CellResolveConfig): void {
        this.screenBuffer = screenBuffer;
        this.config = config;
    }

    public composite(layers: SubsampleLayers): void {
        if (layers.supersampleX * layers.rowsPerCell === 1) {
            this.screenBuffer.mergeRgbLayer(layers.depth, layers.color);
            return;
        }
        const cells = layers.width * layers.height;
        if (this.resolveDepth.length < cells) {
            this.resolveDepth = new Float32Array(cells);
            this.resolveColor = new Int32Array(cells);
        }
        if (layers.halfBlock) {
            if (this.resolveDepthBottom.length < cells) {
                this.resolveDepthBottom = new Float32Array(cells);
                this.resolveColorBottom = new Int32Array(cells);
            }
            this.resolveCells(layers, this.resolveDepth, this.resolveColor, TOP_HALVES);
            this.resolveCells(layers, this.resolveDepthBottom, this.resolveColorBottom, BOTTOM_HALVES);
            this.screenBuffer.mergeRgbSplitLayer(this.resolveDepth, this.resolveColor, this.resolveDepthBottom, this.resolveColorBottom);
        } else {
            this.resolveCells(layers, this.resolveDepth, this.resolveColor, WHOLE_CELL);
            this.screenBuffer.mergeRgbLayer(this.resolveDepth, this.resolveColor);
        }
    }

    private resolveCells(layers: SubsampleLayers, outDepth: Float32Array, outColor: Int32Array, sumRows: {readonly first: number; readonly step: number}): void {
        const {width, height, sums: {nearestDepth, redAndBlue, greenAndUncovered}} = layers, sampleCount = layers.supersampleX * layers.supersampleY;
        const quantMask = this.config.colorQuantMask & PACKED_RGB_MASK;
        const background = (this.config.backgroundColor ?? Color.BLACK) & PACKED_RGB_MASK;
        const bgR = (background >> RED_SHIFT) & CHANNEL_MASK, bgG = (background >> GREEN_SHIFT) & CHANNEL_MASK, bgB = background & CHANNEL_MASK;

        for (let cy = 0, out = 0; cy < height; cy++) {
            let sum = (cy * sumRows.step + sumRows.first) * width;
            for (const rowEnd = out + width; out < rowEnd; out++, sum++) {
                const depth = nearestDepth[sum];
                outDepth[out] = depth;
                if (depth === Number.POSITIVE_INFINITY) continue;
                const uncovered = greenAndUncovered[sum] >> UNCOVERED_COUNT_SHIFT;
                const r = (redAndBlue[sum] >> RED_SUM_SHIFT) + bgR * uncovered;
                const g = ((greenAndUncovered[sum] >> GREEN_SUM_SHIFT) & GREEN_SUM_MASK) + bgG * uncovered;
                const b = (redAndBlue[sum] & BLUE_SUM_MASK) + bgB * uncovered;
                outColor[out] = ((Math.round(r / sampleCount) << RED_SHIFT) | (Math.round(g / sampleCount) << GREEN_SHIFT) | Math.round(b / sampleCount)) & quantMask;
            }
        }
    }
}
