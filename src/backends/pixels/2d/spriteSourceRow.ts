import {WHITE_RGB, RED_SHIFT, GREEN_SHIFT, CHANNEL_MASK, CHANNEL_MAX} from "../../../engine/rendering/packedRgb";
import {RGBA_BYTES_PER_PIXEL} from "../pixelFrame";
import {pixelOfRgb} from "../pixelFramebuffer";

const ALPHA_BYTE_OFFSET = 3;
const GREEN_BYTE_OFFSET = 1;
const BLUE_BYTE_OFFSET = 2;

function clampToByte(value: number): number {
    return value <= 0 ? 0 : value >= CHANNEL_MAX ? CHANNEL_MAX : Math.round(value);
}

function depthFadeOf(depth: number, maxDepthFade: number): number {
    if (maxDepthFade === Number.POSITIVE_INFINITY) return 1;
    const fade = 1 - depth / maxDepthFade;
    return fade < 0 ? 0 : fade > 1 ? 1 : fade;
}

export class SpriteSourceRow {
    public rgb = new Int32Array(0);
    public pixels = new Uint32Array(0);
    public alpha = new Float64Array(0);
    private tinted = false;
    private tintR = 1;
    private tintG = 1;
    private tintB = 1;
    private opacity = 1;
    private fade = 1;

    public begin(sizeX: number, tint: number, opacity: number, depth: number, maxDepthFade: number): void {
        if (this.alpha.length < sizeX) {
            this.rgb = new Int32Array(sizeX);
            this.pixels = new Uint32Array(sizeX);
            this.alpha = new Float64Array(sizeX);
        }
        this.tinted = tint !== WHITE_RGB;
        this.tintR = ((tint >> RED_SHIFT) & CHANNEL_MASK) / CHANNEL_MAX;
        this.tintG = ((tint >> GREEN_SHIFT) & CHANNEL_MASK) / CHANNEL_MAX;
        this.tintB = (tint & CHANNEL_MASK) / CHANNEL_MAX;
        this.opacity = opacity;
        this.fade = depthFadeOf(depth, maxDepthFade);
    }

    public load(rgba: Uint8Array, rowStart: number, firstColumn: number, lastColumn: number): void {
        const {tinted, tintR, tintG, tintB, opacity, fade} = this;
        for (let column = firstColumn; column <= lastColumn; column++) {
            const p = (rowStart + column) * RGBA_BYTES_PER_PIXEL;
            const alpha = (rgba[p + ALPHA_BYTE_OFFSET] / CHANNEL_MAX) * opacity;
            this.alpha[column] = alpha;
            if (alpha <= 0) continue;
            let r: number = rgba[p], g: number = rgba[p + GREEN_BYTE_OFFSET], b: number = rgba[p + BLUE_BYTE_OFFSET];
            if (tinted) {
                r *= tintR;
                g *= tintG;
                b *= tintB;
            }
            if (fade < 1) {
                r *= fade;
                g *= fade;
                b *= fade;
            }
            const rgb = (clampToByte(r) << RED_SHIFT) | (clampToByte(g) << GREEN_SHIFT) | clampToByte(b);
            this.rgb[column] = rgb;
            this.pixels[column] = pixelOfRgb(rgb);
        }
    }
}
