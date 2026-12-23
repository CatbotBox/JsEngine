import {BLACK_RGB, GREEN_SHIFT, RED_SHIFT} from "../../src/engine/rendering";
import {FULL_COVERAGE} from "../../src/engine/rendering/text/glyphSource";
import {PixelFontGlyphSource} from "../../src/engine/rendering/text/pixelFontGlyphSource";
import {RGBA_BYTES_PER_PIXEL} from "../../src/backends/pixels";
import type {PixelFrame} from "../../src/backends/pixels";

const GREEN_OFFSET = 1;
const BLUE_OFFSET = 2;
const LARGEST_TEXT_SCALE = 2;

export function pixelRgbAt(frame: PixelFrame, x: number, y: number): number {
    const index = (y * frame.widthPx + x) * RGBA_BYTES_PER_PIXEL;
    const rgba = frame.rgba;
    return (rgba[index] << RED_SHIFT) | (rgba[index + GREEN_OFFSET] << GREEN_SHIFT) | rgba[index + BLUE_OFFSET];
}

export function pixelsDifferingFrom(frame: PixelFrame, backgroundRgb: number = BLACK_RGB): number {
    let count = 0;
    for (let y = 0; y < frame.heightPx; y++) {
        for (let x = 0; x < frame.widthPx; x++) if (pixelRgbAt(frame, x, y) !== backgroundRgb) count++;
    }
    return count;
}

interface TextMask {
    readonly widthPx: number;
    readonly heightPx: number;
    readonly solid: readonly number[];
    readonly partial: readonly number[];
}

function textMaskOf(glyphs: PixelFontGlyphSource, codePoints: readonly number[], glyphWidthPx: number, glyphHeightPx: number, frameWidthPx: number): TextMask {
    const solid: number[] = [], partial: number[] = [];
    codePoints.forEach((codePoint, glyph) => {
        const coverage = glyphs.coverage(codePoint, glyphWidthPx, glyphHeightPx);
        for (let y = 0; y < glyphHeightPx; y++) for (let x = 0; x < glyphWidthPx; x++) {
            (coverage[y * glyphWidthPx + x] === FULL_COVERAGE ? solid : partial).push(y * frameWidthPx + glyph * glyphWidthPx + x);
        }
    });
    return {widthPx: codePoints.length * glyphWidthPx, heightPx: glyphHeightPx, solid, partial};
}

function packedPixelsOf(frame: PixelFrame): Int32Array {
    const pixels = new Int32Array(frame.widthPx * frame.heightPx);
    for (let index = 0; index < pixels.length; index++) pixels[index] = pixelRgbAt(frame, index, 0);
    return pixels;
}

function matchesAt(pixels: Int32Array, {solid, partial}: TextMask, topLeft: number): boolean {
    const textRgb = pixels[topLeft + solid[0]];
    for (let i = 0; i < partial.length; i++) if (pixels[topLeft + partial[i]] === textRgb) return false;
    for (let i = 0; i < solid.length; i++) if (pixels[topLeft + solid[i]] !== textRgb) return false;
    return true;
}

function showsMask(frame: PixelFrame, pixels: Int32Array, mask: TextMask): boolean {
    if (mask.solid.length === 0) return false;
    for (let top = 0; top + mask.heightPx <= frame.heightPx; top++) {
        for (let left = 0; left + mask.widthPx <= frame.widthPx; left++) if (matchesAt(pixels, mask, top * frame.widthPx + left)) return true;
    }
    return false;
}

export function pixelFrameShowsText(frame: PixelFrame, text: string): boolean {
    const codePoints = Array.from(text, character => character.codePointAt(0)!), glyphs = new PixelFontGlyphSource();
    const unitX = frame.pixelsPerScreenUnitX, unitY = frame.pixelsPerScreenUnitY;
    if (!Number.isInteger(unitX) || !Number.isInteger(unitY)) return false;
    const pixels = packedPixelsOf(frame);
    for (let glyphWidthPx = unitX; glyphWidthPx <= unitX * LARGEST_TEXT_SCALE; glyphWidthPx++) {
        const glyphHeightPx = Math.round(glyphWidthPx * unitY / unitX);
        if (showsMask(frame, pixels, textMaskOf(glyphs, codePoints, glyphWidthPx, glyphHeightPx, frame.widthPx))) return true;
    }
    return false;
}
