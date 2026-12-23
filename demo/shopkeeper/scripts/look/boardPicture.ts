import {SpriteImage} from "@jsengine/engine/rendering/2d";

const RGBA_BYTES = 4;

function sourceOf(at: number, length: number, sourceLength: number, corner: number): number {
    if (at < corner) return at;
    const fromEnd = length - at;
    if (fromEnd <= corner) return sourceLength - fromEnd;
    return corner + (at - corner) % (sourceLength - corner * 2);
}

export function boardPicture(source: SpriteImage, cornerPx: number, widthPx: number, heightPx: number): SpriteImage {
    const rgba = new Uint8Array(widthPx * heightPx * RGBA_BYTES);
    const columns = Array.from({length: widthPx}, (_, x) => sourceOf(x, widthPx, source.sizeX, cornerPx));
    for (let y = 0; y < heightPx; y++) {
        const row = sourceOf(y, heightPx, source.sizeY, cornerPx) * source.sizeX;
        for (let x = 0; x < widthPx; x++) {
            const from = (row + columns[x]) * RGBA_BYTES;
            rgba.set(source.rgba.subarray(from, from + RGBA_BYTES), (y * widthPx + x) * RGBA_BYTES);
        }
    }
    return SpriteImage.fromPixels(widthPx, heightPx, rgba, source.pixelsPerUnit);
}
