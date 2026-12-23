import {SpriteImage} from "@jsengine/engine/rendering/2d";
import {BoardSide} from "../components";

const RGBA_BYTES = 4;

interface PixelArea {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
}

function sourceOf(at: number, length: number, sourceLength: number, corner: number): number {
    if (at < corner) return at;
    const fromEnd = length - at;
    if (fromEnd <= corner) return sourceLength - fromEnd;
    return corner + (at - corner) % (sourceLength - corner * 2);
}

function sideArea(side: BoardSide, cornerPx: number, widthPx: number, heightPx: number): PixelArea {
    if (side === BoardSide.Top) return {left: 0, top: 0, right: widthPx, bottom: cornerPx};
    if (side === BoardSide.Bottom) return {left: 0, top: heightPx - cornerPx, right: widthPx, bottom: heightPx};
    if (side === BoardSide.Left) return {left: 0, top: cornerPx, right: cornerPx, bottom: heightPx - cornerPx};
    if (side === BoardSide.Right) return {left: widthPx - cornerPx, top: cornerPx, right: widthPx, bottom: heightPx - cornerPx};
    return {left: 0, top: 0, right: widthPx, bottom: heightPx};
}

export function boardPicture(source: SpriteImage, side: BoardSide, cornerPx: number, widthPx: number, heightPx: number): SpriteImage {
    const area = sideArea(side, cornerPx, widthPx, heightPx), columns = area.right - area.left, rows = area.bottom - area.top, rgba = new Uint8Array(columns * rows * RGBA_BYTES);
    const sourceColumns = Array.from({length: columns}, (_, x) => sourceOf(area.left + x, widthPx, source.sizeX, cornerPx));
    for (let y = 0; y < rows; y++) {
        const row = sourceOf(area.top + y, heightPx, source.sizeY, cornerPx) * source.sizeX;
        for (let x = 0; x < columns; x++) {
            const from = (row + sourceColumns[x]) * RGBA_BYTES;
            rgba.set(source.rgba.subarray(from, from + RGBA_BYTES), (y * columns + x) * RGBA_BYTES);
        }
    }
    return SpriteImage.fromPixels(columns, rows, rgba, source.pixelsPerUnit);
}
