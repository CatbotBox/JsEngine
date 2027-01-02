import {Color} from "../color";
import {CHANNEL_MASK, GREEN_SHIFT, RED_SHIFT} from "../packedRgb";
import {ASCII_PIXEL_FONT} from "../text/asciiPixelFont";
import {isGlyphColumnLit} from "../text/pixelFont";
import {SpriteImage} from "./spriteImage";

const RGBA_BYTES = 4;
const OPAQUE_ALPHA = 255;
const OUTLINE_PX = 1;
const GAP_PX = 1;
const SPACE_PX = 3;
const NO_COLUMNS = 0;

export interface PixelTextLook {
    readonly color: Color;
    readonly outlineColor: Color;
    readonly pixelsPerUnit: number;
}

type LitPixel = (x: number, y: number) => void;

function litColumnsOf(codePoint: number): readonly number[] {
    const rows = Array.from({length: ASCII_PIXEL_FONT.glyphHeightPx}, (_, row) => ASCII_PIXEL_FONT.glyphRowBits(codePoint, row));
    return Array.from({length: ASCII_PIXEL_FONT.glyphWidthPx}, (_, column) => column).filter(column => rows.some(bits => isGlyphColumnLit(bits, column)));
}

function visitLitPixels(text: string, visit: LitPixel): number {
    let left = NO_COLUMNS;
    for (const character of text) {
        const codePoint = character.codePointAt(0)!, columns = litColumnsOf(codePoint);
        if (columns.length === 0) {
            left += SPACE_PX + GAP_PX;
            continue;
        }
        const first = columns[0];
        for (const column of columns) {
            for (let row = 0; row < ASCII_PIXEL_FONT.glyphHeightPx; row++) if (isGlyphColumnLit(ASCII_PIXEL_FONT.glyphRowBits(codePoint, row), column)) visit(left + column - first, row);
        }
        left += columns[columns.length - 1] - first + 1 + GAP_PX;
    }
    return Math.max(NO_COLUMNS, left - GAP_PX);
}

export function pixelTextImage(text: string, {color, outlineColor, pixelsPerUnit}: PixelTextLook): SpriteImage {
    const textWidth = visitLitPixels(text, () => undefined), width = textWidth + 2 * OUTLINE_PX, height = ASCII_PIXEL_FONT.glyphHeightPx + 2 * OUTLINE_PX;
    const rgba = new Uint8Array(width * height * RGBA_BYTES);
    const put = (x: number, y: number, rgb: Color): void => rgba.set([rgb >> RED_SHIFT & CHANNEL_MASK, rgb >> GREEN_SHIFT & CHANNEL_MASK, rgb & CHANNEL_MASK, OPAQUE_ALPHA], (y * width + x) * RGBA_BYTES);
    visitLitPixels(text, (x, y) => {
        for (let down = 0; down <= 2 * OUTLINE_PX; down++) for (let right = 0; right <= 2 * OUTLINE_PX; right++) put(x + right, y + down, outlineColor);
    });
    visitLitPixels(text, (x, y) => put(x + OUTLINE_PX, y + OUTLINE_PX, color));
    return SpriteImage.fromPixels(width, height, rgba, pixelsPerUnit);
}
