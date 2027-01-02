import type {Color} from "@jsengine/engine/rendering";
import {pixelTextImage, SpriteImage} from "@jsengine/engine/rendering/2d";

const RGBA_BYTES = 4;
const OPAQUE = 255;
const BYTE = 0xff;
const RED_SHIFT = 16;
const GREEN_SHIFT = 8;
const PADDING_PX = 3;
const TAIL_PX = 4;
const CORNER_PX = 2;

export interface BubbleLook {
    readonly rgb: Color;
    readonly paperRgb: Color;
    readonly outlineRgb: Color;
    readonly pixelsPerUnit: number;
}

export function bubbleImage(text: string, {rgb, paperRgb, outlineRgb, pixelsPerUnit}: BubbleLook): SpriteImage {
    const words = pixelTextImage(text, {color: rgb, outlineColor: paperRgb, pixelsPerUnit}), width = words.sizeX + 2 * PADDING_PX, boxHeight = words.sizeY + 2 * PADDING_PX, height = boxHeight + TAIL_PX;
    const rgba = new Uint8Array(width * height * RGBA_BYTES), middle = Math.floor(width / 2);
    const isInside = (x: number, y: number): boolean => {
        if (y >= boxHeight) return Math.abs(x - middle) < height - 1 - y;
        const fromSide = Math.min(x, width - 1 - x), fromEdge = Math.min(y, boxHeight - 1 - y);
        return fromSide >= 0 && fromEdge >= 0 && fromSide + fromEdge >= CORNER_PX;
    };
    const put = (x: number, y: number, color: Color): void => rgba.set([color >> RED_SHIFT & BYTE, color >> GREEN_SHIFT & BYTE, color & BYTE, OPAQUE], (y * width + x) * RGBA_BYTES);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        if (!isInside(x, y)) continue;
        put(x, y, isInside(x - 1, y) && isInside(x + 1, y) && isInside(x, y - 1) && isInside(x, y + 1) ? paperRgb : outlineRgb);
    }
    for (let y = 0; y < words.sizeY; y++) for (let x = 0; x < words.sizeX; x++) {
        const from = (y * words.sizeX + x) * RGBA_BYTES;
        if (words.rgba[from + RGBA_BYTES - 1] === OPAQUE) rgba.set(words.rgba.subarray(from, from + RGBA_BYTES), ((y + PADDING_PX) * width + x + PADDING_PX) * RGBA_BYTES);
    }
    return SpriteImage.fromPixels(width, height, rgba, pixelsPerUnit);
}
