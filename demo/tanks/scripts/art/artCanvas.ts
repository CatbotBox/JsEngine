import {CHANNEL_MASK, CHANNEL_MAX, Color, GREEN_SHIFT, RED_SHIFT} from "@jsengine/engine/rendering";
import {SpriteImage} from "@jsengine/engine/rendering/2d";

const CHANNELS = 4;
const RED = 0;
const GREEN = 1;
const BLUE = 2;
const ALPHA = 3;
const CLEAR = 0;
const SOLID = 1;
const HALF = 0.5;
const SIDES = 2;
const SOLID_ALPHA = 0.95;
const SHADOW_RGB = Color.BLACK;
const NO_TRIM = 0;
const FAINTEST = 0.012;

export class ArtCanvas {
    public readonly width: number;
    public readonly height: number;
    private readonly _data: Float32Array;

    public constructor(widthUnits: number, heightUnits: number, public readonly pixelsPerUnit: number) {
        this.width = Math.max(SIDES, Math.round(widthUnits * pixelsPerUnit * HALF) * SIDES);
        this.height = Math.max(SIDES, Math.round(heightUnits * pixelsPerUnit * HALF) * SIDES);
        this._data = new Float32Array(this.width * this.height * CHANNELS);
    }

    public xUnitsAt(column: number): number {
        return (column + HALF - this.width * HALF) / this.pixelsPerUnit;
    }

    public yUnitsAt(row: number): number {
        return (row + HALF - this.height * HALF) / this.pixelsPerUnit;
    }

    public columnAt(xUnits: number): number {
        return Math.max(0, Math.min(this.width, Math.floor(xUnits * this.pixelsPerUnit + this.width * HALF)));
    }

    public rowAt(yUnits: number): number {
        return Math.max(0, Math.min(this.height, Math.floor(yUnits * this.pixelsPerUnit + this.height * HALF)));
    }

    public alphaAt(column: number, row: number): number {
        if (column < 0 || row < 0 || column >= this.width || row >= this.height) return CLEAR;
        return this._data[(row * this.width + column) * CHANNELS + ALPHA];
    }

    public blend(column: number, row: number, rgb: Color, light: number, opacity: number): void {
        const data = this._data, at = (row * this.width + column) * CHANNELS, keep = SOLID - opacity, gain = light * opacity;
        data[at + RED] = data[at + RED] * keep + ((rgb >> RED_SHIFT) & CHANNEL_MASK) * gain;
        data[at + GREEN] = data[at + GREEN] * keep + ((rgb >> GREEN_SHIFT) & CHANNEL_MASK) * gain;
        data[at + BLUE] = data[at + BLUE] * keep + (rgb & CHANNEL_MASK) * gain;
        data[at + ALPHA] = data[at + ALPHA] * keep + opacity;
    }

    public light(column: number, row: number, factor: number): void {
        const data = this._data, at = (row * this.width + column) * CHANNELS;
        data[at + RED] *= factor;
        data[at + GREEN] *= factor;
        data[at + BLUE] *= factor;
    }

    public paintOver(layer: ArtCanvas): void {
        const data = this._data, above = layer._data;
        for (let at = 0; at < data.length; at += CHANNELS) {
            const alpha = above[at + ALPHA];
            if (alpha <= CLEAR) continue;
            const keep = SOLID - alpha;
            data[at + RED] = data[at + RED] * keep + above[at + RED];
            data[at + GREEN] = data[at + GREEN] * keep + above[at + GREEN];
            data[at + BLUE] = data[at + BLUE] * keep + above[at + BLUE];
            data[at + ALPHA] = data[at + ALPHA] * keep + alpha;
        }
    }

    public outlineBeneath(rgb: Color, opacity: number = SOLID): void {
        this.paintBeneath((column, row) => Math.max(this.alphaAt(column - 1, row), this.alphaAt(column + 1, row), this.alphaAt(column, row - 1), this.alphaAt(column, row + 1)) >= SOLID_ALPHA, rgb, opacity);
    }

    public shadowBeneath(columns: number, rows: number, opacity: number): void {
        this.paintBeneath((column, row) => {
            for (let step = Math.max(columns, rows); step > 0; step--) if (this.alphaAt(column - Math.min(step, columns), row - Math.min(step, rows)) >= SOLID_ALPHA) return true;
            return false;
        }, SHADOW_RGB, opacity);
    }

    public softShadowBeneath(offsetXUnits: number, offsetYUnits: number, blurUnits: number, opacity: number): void {
        const reach = Math.max(SOLID, Math.round(blurUnits * this.pixelsPerUnit)), shiftX = Math.round(offsetXUnits * this.pixelsPerUnit), shiftY = Math.round(offsetYUnits * this.pixelsPerUnit), data = this._data;
        const across = this.blurred(this.alphas(), this.width, this.height, reach, shiftX, SOLID, this.width), shares = this.blurred(across, this.height, this.width, reach, shiftY, this.width, SOLID);
        for (let index = 0; index < shares.length; index++) data[index * CHANNELS + ALPHA] += shares[index] * opacity * (SOLID - data[index * CHANNELS + ALPHA]);
    }

    public toImage(): SpriteImage {
        return this.imageWithout(NO_TRIM, NO_TRIM);
    }

    public toTrimmedImage(): SpriteImage {
        const width = this.width, height = this.height;
        let trimX = width / SIDES - SOLID, trimY = height / SIDES - SOLID;
        for (let row = 0; row < height; row++) {
            for (let column = 0; column < width; column++) {
                if (this._data[(row * width + column) * CHANNELS + ALPHA] < FAINTEST) continue;
                trimX = Math.min(trimX, column, width - SOLID - column);
                trimY = Math.min(trimY, row, height - SOLID - row);
            }
        }
        return this.imageWithout(trimX, trimY);
    }

    private imageWithout(trimX: number, trimY: number): SpriteImage {
        const width = this.width - trimX * SIDES, height = this.height - trimY * SIDES, rgba = new Uint8Array(width * height * CHANNELS), data = this._data;
        for (let row = 0; row < height; row++) {
            const from = ((row + trimY) * this.width + trimX) * CHANNELS, to = row * width * CHANNELS;
            for (let at = 0; at < width * CHANNELS; at += CHANNELS) {
                const alpha = data[from + at + ALPHA];
                if (alpha < FAINTEST) continue;
                rgba[to + at + RED] = Math.min(CHANNEL_MAX, data[from + at + RED] / alpha + HALF);
                rgba[to + at + GREEN] = Math.min(CHANNEL_MAX, data[from + at + GREEN] / alpha + HALF);
                rgba[to + at + BLUE] = Math.min(CHANNEL_MAX, data[from + at + BLUE] / alpha + HALF);
                rgba[to + at + ALPHA] = Math.min(CHANNEL_MAX, alpha * CHANNEL_MAX + HALF);
            }
        }
        return SpriteImage.fromPixels(width, height, rgba, this.pixelsPerUnit);
    }

    private alphas(): Float32Array {
        const alphas = new Float32Array(this.width * this.height);
        for (let index = 0; index < alphas.length; index++) alphas[index] = this._data[index * CHANNELS + ALPHA];
        return alphas;
    }

    private blurred(from: Float32Array, length: number, lines: number, reach: number, shift: number, step: number, lineStep: number): Float32Array {
        const to = new Float32Array(from.length), samples = reach * SIDES + SOLID;
        for (let line = 0; line < lines; line++) {
            const start = line * lineStep;
            let sum = CLEAR;
            for (let at = -reach - shift; at < length + reach; at++) {
                const entering = at + reach, leaving = at - reach - SOLID;
                if (entering >= 0 && entering < length) sum += from[start + entering * step];
                if (leaving >= 0 && leaving < length) sum -= from[start + leaving * step];
                const target = at + shift;
                if (target >= 0 && target < length) to[start + target * step] = sum / samples;
            }
        }
        return to;
    }

    private paintBeneath(isBeneath: (column: number, row: number) => boolean, rgb: Color, opacity: number): void {
        const beneath: number[] = [];
        for (let row = 0; row < this.height; row++) {
            for (let column = 0; column < this.width; column++) if (this.alphaAt(column, row) < SOLID_ALPHA && isBeneath(column, row)) beneath.push(row * this.width + column);
        }
        const data = this._data;
        for (const index of beneath) {
            const at = index * CHANNELS, added = opacity * (SOLID - data[at + ALPHA]);
            data[at + RED] += ((rgb >> RED_SHIFT) & CHANNEL_MASK) * added;
            data[at + GREEN] += ((rgb >> GREEN_SHIFT) & CHANNEL_MASK) * added;
            data[at + BLUE] += (rgb & CHANNEL_MASK) * added;
            data[at + ALPHA] += added;
        }
    }
}
