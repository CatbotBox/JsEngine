import {DEFAULT_PIXELS_PER_UNIT} from "../../../engine/rendering/2d/pixelsPerUnit";
import type {SpriteImage} from "../../../engine/rendering/2d/spriteImage";
import type {BlittableSpriteImage} from "./spriteCellRasterizer";

const RGBA_BYTES = 4;
const GREEN_BYTE = 1;
const BLUE_BYTE = 2;
const ALPHA_BYTE = 3;
const MIN_SIDE_UNITS = 1;
const NO_PIXELS = 0;
const MIN_AVERAGE_ALPHA = 127.5;

const unitImages = new WeakMap<SpriteImage, BlittableSpriteImage>();

function wholeUnits(sizePx: number, pixelsPerUnit: number): number {
    return sizePx === NO_PIXELS ? NO_PIXELS : Math.max(MIN_SIDE_UNITS, Math.round(sizePx / pixelsPerUnit));
}

function overlapPx(pixel: number, fromPx: number, toPx: number): number {
    return Math.min(pixel + 1, toPx) - Math.max(pixel, fromPx);
}

function averagedToUnits(image: SpriteImage): BlittableSpriteImage {
    const sizeX = wholeUnits(image.sizeX, image.pixelsPerUnit), sizeY = wholeUnits(image.sizeY, image.pixelsPerUnit);
    const rgba = new Uint8Array(sizeX * sizeY * RGBA_BYTES), source = image.rgba;
    const pxPerColumn = image.sizeX / sizeX, pxPerRow = image.sizeY / sizeY;
    for (let row = 0; row < sizeY; row++) {
        const topPx = row * pxPerRow, bottomPx = Math.min(image.sizeY, topPx + pxPerRow);
        for (let column = 0; column < sizeX; column++) {
            const leftPx = column * pxPerColumn, rightPx = Math.min(image.sizeX, leftPx + pxPerColumn);
            let area = 0, alphaSum = 0, redSum = 0, greenSum = 0, blueSum = 0;
            for (let y = Math.floor(topPx); y < bottomPx; y++) {
                const rowOverlap = overlapPx(y, topPx, bottomPx);
                for (let x = Math.floor(leftPx); x < rightPx; x++) {
                    const from = (y * image.sizeX + x) * RGBA_BYTES, overlap = rowOverlap * overlapPx(x, leftPx, rightPx);
                    const alpha = source[from + ALPHA_BYTE] * overlap;
                    area += overlap;
                    alphaSum += alpha;
                    redSum += source[from] * alpha;
                    greenSum += source[from + GREEN_BYTE] * alpha;
                    blueSum += source[from + BLUE_BYTE] * alpha;
                }
            }
            if (alphaSum < MIN_AVERAGE_ALPHA * area) continue;
            const to = (row * sizeX + column) * RGBA_BYTES;
            rgba[to] = Math.round(redSum / alphaSum);
            rgba[to + GREEN_BYTE] = Math.round(greenSum / alphaSum);
            rgba[to + BLUE_BYTE] = Math.round(blueSum / alphaSum);
            rgba[to + ALPHA_BYTE] = Math.round(alphaSum / area);
        }
    }
    return {sizeX, sizeY, rgba};
}

export function imageAtOnePixelPerUnit(image: SpriteImage): BlittableSpriteImage {
    if (image.pixelsPerUnit === DEFAULT_PIXELS_PER_UNIT) return image;
    let unitImage = unitImages.get(image);
    if (unitImage === undefined) {
        unitImage = averagedToUnits(image);
        unitImages.set(image, unitImage);
    }
    return unitImage;
}
