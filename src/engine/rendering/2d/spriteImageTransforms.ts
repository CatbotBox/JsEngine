import {SpriteImage} from "./spriteImage";

const RGBA_BYTES = 4;
const MIN_REGION_EXTENT = 1;

function isRegionInside(image: SpriteImage, x: number, y: number, width: number, height: number): boolean {
    const isWhole = Number.isSafeInteger(x) && Number.isSafeInteger(y) && Number.isSafeInteger(width) && Number.isSafeInteger(height);
    return isWhole && x >= 0 && y >= 0 && width >= MIN_REGION_EXTENT && height >= MIN_REGION_EXTENT && x + width <= image.sizeX && y + height <= image.sizeY;
}

export function spriteImageRegion(image: SpriteImage, x: number, y: number, width: number, height: number): SpriteImage {
    if (!isRegionInside(image, x, y, width, height)) {
        throw new Error(`spriteImageRegion: the rectangle x ${x}, y ${y}, ${width}x${height} must be whole numbers with a size of at least 1 inside the ${image.sizeX}x${image.sizeY} image`);
    }
    const rgba = new Uint8Array(width * height * RGBA_BYTES);
    const rowBytes = width * RGBA_BYTES;
    for (let row = 0; row < height; row++) {
        const from = ((y + row) * image.sizeX + x) * RGBA_BYTES;
        rgba.set(image.rgba.subarray(from, from + rowBytes), row * rowBytes);
    }
    return SpriteImage.fromPixels(width, height, rgba, image.pixelsPerUnit);
}

export function mirroredSpriteImageX(image: SpriteImage): SpriteImage {
    const width = image.sizeX, height = image.sizeY, source = image.rgba, rgba = new Uint8Array(source.length);
    for (let y = 0; y < height; y++) {
        const rowStart = y * width;
        for (let x = 0; x < width; x++) {
            const from = (rowStart + x) * RGBA_BYTES, to = (rowStart + width - 1 - x) * RGBA_BYTES;
            for (let channel = 0; channel < RGBA_BYTES; channel++) rgba[to + channel] = source[from + channel];
        }
    }
    return SpriteImage.fromPixels(width, height, rgba, image.pixelsPerUnit);
}
