import {encodeJpeg} from "../../../src/engine/rendering/3d";
import {clamp01} from "./noise";

export type Rgb = readonly [r: number, g: number, b: number];

export interface SurfacePoint {
    readonly color: Rgb;
    readonly height: number;
}

export type SurfacePainter = (u: number, v: number) => SurfacePoint;

const RGBA_CHANNELS = 4;
const CHANNEL_MAX = 255;
const TEXEL_CENTRE = 0.5;
const CAVITY_REACH_TEXELS = 2;
const CAVITY_SAMPLES = 4;

const CAVITY_STRENGTH = 2.2;

export function gray(shade: number): Rgb {
    return [shade, shade, shade];
}

export function shaded([r, g, b]: Rgb, factor: number): Rgb {
    return [r * factor, g * factor, b * factor];
}

export function blended(a: Rgb, b: Rgb, t: number): Rgb {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function paintedJpeg(width: number, height: number, painter: SurfacePainter, quality: number): Uint8Array {
    const points: SurfacePoint[] = [], rgba = new Uint8Array(width * height * RGBA_CHANNELS);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) points.push(painter((x + TEXEL_CENTRE) / width, (y + TEXEL_CENTRE) / height));
    }
    const heightAt = (x: number, y: number): number => points[((y + height) % height) * width + (x + width) % width].height;
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const {color, height: here} = points[y * width + x], reach = CAVITY_REACH_TEXELS;
            const around = (heightAt(x + reach, y) + heightAt(x - reach, y) + heightAt(x, y + reach) + heightAt(x, y - reach)) / CAVITY_SAMPLES;
            const light = 1 + Math.min(0, here - around) * CAVITY_STRENGTH;
            const offset = (y * width + x) * RGBA_CHANNELS;
            for (let channel = 0; channel < color.length; channel++) {
                rgba[offset + channel] = Math.round(clamp01(color[channel] * light) * CHANNEL_MAX);
            }
            rgba[offset + RGBA_CHANNELS - 1] = CHANNEL_MAX;
        }
    }
    return encodeJpeg(width, height, rgba, {quality});
}
