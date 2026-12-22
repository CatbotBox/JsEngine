import {SpriteImage} from "../rendering/2d/spriteImage";

const RGBA_BYTES = 4;

export function finerSpriteImage(image: SpriteImage, pixelsPerUnit: number): SpriteImage {
    const width = image.sizeX * pixelsPerUnit, height = image.sizeY * pixelsPerUnit;
    const rgba = new Uint8Array(width * height * RGBA_BYTES);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const from = (Math.floor(y / pixelsPerUnit) * image.sizeX + Math.floor(x / pixelsPerUnit)) * RGBA_BYTES;
            rgba.set(image.rgba.subarray(from, from + RGBA_BYTES), (y * width + x) * RGBA_BYTES);
        }
    }
    return SpriteImage.fromPixels(width, height, rgba, pixelsPerUnit);
}
