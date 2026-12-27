import type {Color} from "@jsengine/engine/rendering";
import {CHANNEL_MASK, CHANNEL_MAX, GREEN_SHIFT, RED_SHIFT} from "@jsengine/engine/rendering";
import {SpriteImage} from "@jsengine/engine/rendering/2d";

const RGBA_BYTES = 4;
const RED = 0;
const GREEN = 1;
const BLUE = 2;
const ALPHA = 3;
const TRANSPARENT = 0;
const BLUE_SHIFT = 0;
const NEIGHBOUR_STEPS: readonly (readonly [number, number])[] = [[-1, 0], [1, 0], [0, -1], [0, 1]];

function isOpaqueAt(rgba: Uint8Array, width: number, height: number, x: number, y: number): boolean {
    if (x < 0 || y < 0 || x >= width || y >= height) return false;
    return rgba[(y * width + x) * RGBA_BYTES + ALPHA] !== TRANSPARENT;
}

function touchesOpaque(rgba: Uint8Array, width: number, height: number, x: number, y: number): boolean {
    return NEIGHBOUR_STEPS.some(([stepX, stepY]) => isOpaqueAt(rgba, width, height, x + stepX, y + stepY));
}

export function outlinedOf(image: SpriteImage, rgb: Color): SpriteImage {
    const width = image.sizeX, height = image.sizeY, source = image.rgba, rgba = source.slice();
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            if (isOpaqueAt(source, width, height, x, y) || !touchesOpaque(source, width, height, x, y)) continue;
            const at = (y * width + x) * RGBA_BYTES;
            rgba[at + RED] = (rgb >> RED_SHIFT) & CHANNEL_MASK;
            rgba[at + GREEN] = (rgb >> GREEN_SHIFT) & CHANNEL_MASK;
            rgba[at + BLUE] = (rgb >> BLUE_SHIFT) & CHANNEL_MASK;
            rgba[at + ALPHA] = CHANNEL_MAX;
        }
    }
    return SpriteImage.fromPixels(width, height, rgba);
}
