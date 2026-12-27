import {Color} from "@jsengine/engine/rendering";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {mixedRgb} from "../look/pixelCanvas";
import {ArtCanvas} from "./artCanvas";
import {PIXEL_UNITS, pixelRows} from "./artKit";
import {paintParts, PLAIN_FRAME} from "./artParts";

const GLYPHS: Readonly<Record<string, readonly string[]>> = {
    "+": ["...", ".#.", "###", ".#.", "..."],
    "0": ["###", "#.#", "#.#", "#.#", "###"],
    "1": [".#.", "##.", ".#.", ".#.", "###"],
    "2": ["###", "..#", "###", "#..", "###"],
    "3": ["###", "..#", ".##", "..#", "###"],
    "4": ["#.#", "#.#", "###", "..#", "..#"],
    "5": ["###", "#..", "###", "..#", "###"],
    "6": ["###", "#..", "###", "#.#", "###"],
    "7": ["###", "..#", ".#.", ".#.", ".#."],
    "8": ["###", "#.#", "###", "#.#", "###"],
    "9": ["###", "#.#", "###", "..#", "###"],
};
const DOT_UNITS = PIXEL_UNITS * 2;
const MARGIN_UNITS = 0.8;
const SIDES = 2;
const OUTLINE_RGB = Color.hex("#120c04");
const HIGHLIGHT_SHARE = 0.55;
const HIGHLIGHT_ROWS = 2;
const GLYPH_GAP = ".";

export function drawnPopup(text: string, rgb: Color, pixelsPerUnit: number): SpriteImage | undefined {
    const glyphs = [...text].flatMap(character => GLYPHS[character] === undefined ? [] : [GLYPHS[character]]);
    if (text.length === 0 || glyphs.length !== text.length) return undefined;
    const rows = glyphs[0].map((_, y) => glyphs.map(glyph => y < HIGHLIGHT_ROWS ? glyph[y].replaceAll("#", "^") : glyph[y]).join(GLYPH_GAP));
    const canvas = new ArtCanvas(rows[0].length * DOT_UNITS + MARGIN_UNITS * SIDES, rows.length * DOT_UNITS + MARGIN_UNITS * SIDES, pixelsPerUnit);
    paintParts(canvas, pixelRows(rows, {"#": {rgb}, "^": {rgb: mixedRgb(rgb, Color.hex("#ffffff"), HIGHLIGHT_SHARE)}}, DOT_UNITS), PLAIN_FRAME);
    canvas.outlineBeneath(OUTLINE_RGB);
    return canvas.toTrimmedImage();
}
