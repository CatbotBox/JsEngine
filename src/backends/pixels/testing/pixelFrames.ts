import {GREEN_SHIFT, RED_SHIFT} from "../../../engine/rendering/packedRgb";
import {ASCII_PIXEL_FONT} from "../../../engine/rendering/text/asciiPixelFont";
import {isGlyphColumnLit} from "../../../engine/rendering/text/pixelFont";
import {RGBA_BYTES_PER_PIXEL} from "../pixelFrame";
import type {PixelFrame} from "../pixelFrame";
import type {PixelFramebuffer} from "../pixelFramebuffer";

const GREEN_BYTE = 1;
const BLUE_BYTE = 2;
const FONT_UNIT_WIDTH_PX = 8;
const FONT_UNIT_HEIGHT_PX = 16;
const UNKNOWN_COLOUR = "?";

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

export function rgbsIn(frame: PixelFrame, left: number, top: number, right: number, bottom: number): Set<number> {
    const colours = new Set<number>();
    for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) colours.add(rgbAt(frame, x, y));
    return colours;
}

export function pixelPicture(frame: PixelFrame, left: number, top: number, width: number, height: number, symbols: ReadonlyMap<number, string>): string[] {
    return Array.from({length: height}, (_, y) => Array.from({length: width}, (_, x) => symbols.get(rgbAt(frame, left + x, top + y)) ?? UNKNOWN_COLOUR).join(""));
}

export function showsFontGlyph(frame: PixelFrame, character: string, column: number, row: number, litRgb: number, unlitRgb: number): boolean {
    const codePoint = character.codePointAt(0)!;
    for (let y = 0; y < FONT_UNIT_HEIGHT_PX; y++) {
        const bits = ASCII_PIXEL_FONT.glyphRowBits(codePoint, y);
        for (let x = 0; x < FONT_UNIT_WIDTH_PX; x++) {
            if (rgbAt(frame, column * FONT_UNIT_WIDTH_PX + x, row * FONT_UNIT_HEIGHT_PX + y) !== (isGlyphColumnLit(bits, x) ? litRgb : unlitRgb)) return false;
        }
    }
    return true;
}

export interface TileMarks {
    readonly drawnTiles: number;
    readonly unmarkedDrawnPixels: number;
}

export function tileMarksOf(framebuffer: PixelFramebuffer, backgroundRgb: number): TileMarks {
    const frame = framebuffer.toPixelFrame(), {drawn, columns, tileSizePx} = framebuffer.drawnTiles;
    const tiles = new Set<number>();
    let unmarkedDrawnPixels = 0;
    for (let y = 0; y < frame.heightPx; y++) {
        for (let x = 0; x < frame.widthPx; x++) {
            if (rgbAt(frame, x, y) === backgroundRgb) continue;
            const tile = Math.floor(y / tileSizePx) * columns + Math.floor(x / tileSizePx);
            tiles.add(tile);
            if (drawn[tile] === 0) unmarkedDrawnPixels++;
        }
    }
    return {drawnTiles: tiles.size, unmarkedDrawnPixels};
}
