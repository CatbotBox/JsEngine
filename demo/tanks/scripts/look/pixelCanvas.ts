import {CHANNEL_MASK, CHANNEL_MAX, GREEN_SHIFT, RED_SHIFT} from "@jsengine/engine/rendering";
import {SpriteImage} from "@jsengine/engine/rendering/2d";

const RGBA_BYTES = 4;
const RED = 0;
const GREEN = 1;
const BLUE = 2;
const ALPHA = 3;
const NO_CHANNEL = 0;
const FULL_OPACITY = 1;
const WHOLE = 1;
const FIRST_PIXEL = 0;

function channelOf(rgb: number, shift: number): number {
    return (rgb >> shift) & CHANNEL_MASK;
}

function clampedChannel(value: number): number {
    return Math.max(NO_CHANNEL, Math.min(CHANNEL_MAX, Math.round(value)));
}

function rgbOf(red: number, green: number, blue: number): number {
    return (clampedChannel(red) << RED_SHIFT) | (clampedChannel(green) << GREEN_SHIFT) | clampedChannel(blue);
}

export function scaledRgb(rgb: number, factor: number): number {
    return rgbOf(channelOf(rgb, RED_SHIFT) * factor, channelOf(rgb, GREEN_SHIFT) * factor, channelOf(rgb, NO_CHANNEL) * factor);
}

export function mixedRgb(from: number, to: number, fraction: number): number {
    const keep = WHOLE - fraction;
    return rgbOf(
        channelOf(from, RED_SHIFT) * keep + channelOf(to, RED_SHIFT) * fraction,
        channelOf(from, GREEN_SHIFT) * keep + channelOf(to, GREEN_SHIFT) * fraction,
        channelOf(from, NO_CHANNEL) * keep + channelOf(to, NO_CHANNEL) * fraction,
    );
}

export class PixelCanvas {
    public readonly rgba: Uint8Array;

    public constructor(public readonly width: number, public readonly height: number) {
        this.rgba = new Uint8Array(width * height * RGBA_BYTES);
    }

    public paint(x: number, y: number, rgb: number, opacity: number = FULL_OPACITY): void {
        if (x < FIRST_PIXEL || y < FIRST_PIXEL || x >= this.width || y >= this.height) return;
        const at = (y * this.width + x) * RGBA_BYTES;
        this.rgba[at + RED] = channelOf(rgb, RED_SHIFT);
        this.rgba[at + GREEN] = channelOf(rgb, GREEN_SHIFT);
        this.rgba[at + BLUE] = channelOf(rgb, NO_CHANNEL);
        this.rgba[at + ALPHA] = clampedChannel(opacity * CHANNEL_MAX);
    }

    public fill(left: number, top: number, width: number, height: number, rgb: number): void {
        for (let y = top; y < top + height; y++) for (let x = left; x < left + width; x++) this.paint(x, y, rgb);
    }

    public toImage(): SpriteImage {
        return SpriteImage.fromPixels(this.width, this.height, this.rgba);
    }
}

export function silhouetteOf(image: SpriteImage, rgb: number): SpriteImage {
    const rgba = image.rgba.slice();
    for (let at = 0; at < rgba.length; at += RGBA_BYTES) {
        if (rgba[at + ALPHA] === NO_CHANNEL) continue;
        rgba[at + RED] = channelOf(rgb, RED_SHIFT);
        rgba[at + GREEN] = channelOf(rgb, GREEN_SHIFT);
        rgba[at + BLUE] = channelOf(rgb, NO_CHANNEL);
    }
    return SpriteImage.fromPixels(image.sizeX, image.sizeY, rgba);
}
