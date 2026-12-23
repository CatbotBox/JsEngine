import {GREEN_SHIFT, RED_SHIFT} from "../../../engine/rendering/packedRgb";
import {RGBA_BYTES_PER_PIXEL} from "../pixelFrame";
import type {PixelFrame} from "../pixelFrame";

const GREEN_BYTE = 1;
const BLUE_BYTE = 2;

export interface PixelBounds {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
    readonly pixels: number;
}

export function rgbAt(frame: PixelFrame, x: number, y: number): number {
    const i = (y * frame.widthPx + x) * RGBA_BYTES_PER_PIXEL;
    return (frame.rgba[i] << RED_SHIFT) | (frame.rgba[i + GREEN_BYTE] << GREEN_SHIFT) | frame.rgba[i + BLUE_BYTE];
}

export function boundsOf(frame: PixelFrame, rgb: number): PixelBounds {
    let left = frame.widthPx, top = frame.heightPx, right = 0, bottom = 0, pixels = 0;
    for (let y = 0; y < frame.heightPx; y++) {
        for (let x = 0; x < frame.widthPx; x++) {
            if (rgbAt(frame, x, y) !== rgb) continue;
            left = Math.min(left, x);
            top = Math.min(top, y);
            right = Math.max(right, x + 1);
            bottom = Math.max(bottom, y + 1);
            pixels++;
        }
    }
    return {left, top, right, bottom, pixels};
}
