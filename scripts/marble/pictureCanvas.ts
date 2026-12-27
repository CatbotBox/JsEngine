import {writeFileSync} from "fs";
import {encodePng} from "../../src/engine/assets/image/png";
import {Color} from "../../src/engine/rendering";
import type {HexColorText} from "../../src/engine/rendering";
import {nodeDeflate} from "../../src/hosts/terminal";

const RGBA_CHANNELS = 4;
const COLOR_CHANNELS = 3;
const ALPHA_CHANNEL = 3;
const CHANNEL_MAX = 255;
const RED_SHIFT = 16;
const GREEN_SHIFT = 8;
const COLOR_STEPS = 32;
const ALPHA_STEPS = 16;
const HALF_PIXEL = 0.5;
const CLEAR = 0;
const OPAQUE = 1;

export type Rgb = readonly [number, number, number];
export type Point = readonly [number, number];
export type DistanceField = (x: number, y: number) => number;
export type Shade = (x: number, y: number) => Rgb;

export function rgb(text: HexColorText): Rgb {
    const hex = Color.hex(text);
    return [(hex >> RED_SHIFT) & CHANNEL_MAX, (hex >> GREEN_SHIFT) & CHANNEL_MAX, hex & CHANNEL_MAX];
}

export function mixed(from: Rgb, to: Rgb, share: number): Rgb {
    const at = Math.max(CLEAR, Math.min(OPAQUE, share));
    return [from[0] + (to[0] - from[0]) * at, from[1] + (to[1] - from[1]) * at, from[2] + (to[2] - from[2]) * at];
}

function stepped(value: number, max: number, steps: number): number {
    return Math.round(Math.max(CLEAR, Math.min(max, value)) / max * steps) / steps * max;
}

export class PictureCanvas {
    private readonly _color: Float64Array;
    private readonly _alpha: Float64Array;

    public constructor(public readonly widthPx: number, public readonly heightPx: number, private readonly _pxPerUnit: number) {
        this._color = new Float64Array(widthPx * heightPx * RGBA_CHANNELS);
        this._alpha = new Float64Array(widthPx * heightPx);
    }

    public paint(shape: DistanceField, shade: Shade, opacity: number = OPAQUE, softnessPx: number = OPAQUE): void {
        for (let row = 0; row < this.heightPx; row++) {
            for (let column = 0; column < this.widthPx; column++) {
                const x = (column + HALF_PIXEL) / this._pxPerUnit, y = (row + HALF_PIXEL) / this._pxPerUnit;
                const coverage = Math.min(OPAQUE, HALF_PIXEL - shape(x, y) * this._pxPerUnit / softnessPx) * opacity;
                if (coverage > CLEAR) this.blend(row * this.widthPx + column, shade(x, y), coverage);
            }
        }
    }

    public write(file: string): number {
        const rgba = new Uint8Array(this.widthPx * this.heightPx * RGBA_CHANNELS);
        for (let pixel = 0; pixel < this._alpha.length; pixel++) {
            const alpha = stepped(this._alpha[pixel], OPAQUE, ALPHA_STEPS);
            if (alpha === CLEAR) continue;
            for (let channel = 0; channel < COLOR_CHANNELS; channel++) rgba[pixel * RGBA_CHANNELS + channel] = stepped(this._color[pixel * RGBA_CHANNELS + channel], CHANNEL_MAX, COLOR_STEPS);
            rgba[pixel * RGBA_CHANNELS + ALPHA_CHANNEL] = alpha * CHANNEL_MAX;
        }
        const bytes = encodePng(this.widthPx, this.heightPx, rgba, nodeDeflate);
        writeFileSync(file, bytes);
        return bytes.length;
    }

    private blend(pixel: number, color: Rgb, coverage: number): void {
        const under = this._alpha[pixel] * (OPAQUE - coverage), alpha = coverage + under;
        for (let channel = 0; channel < COLOR_CHANNELS; channel++) {
            const at = pixel * RGBA_CHANNELS + channel;
            this._color[at] = (color[channel] * coverage + this._color[at] * under) / alpha;
        }
        this._alpha[pixel] = alpha;
    }
}
