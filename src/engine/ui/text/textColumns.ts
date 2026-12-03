import type {UiTextMetrics} from "./textMetrics";

const COLUMNS_PER_GLYPH = 1;
const LINE_BREAK = "\n";
const COLUMN_EPSILON_UNITS = 1e-4;

export interface TextExtent {
    readonly widthUnits: number;
    readonly lines: number;
}

export function glyphColumnsOf(_codePoint: number): number {
    return COLUMNS_PER_GLYPH;
}

export function lineWidthUnits(line: string, metrics: UiTextMetrics): number {
    let units = 0;
    for (const glyph of line) units += metrics.advanceOf(glyph.codePointAt(0)!);
    return units;
}

export function wholeColumnsIn(widthUnits: number): number {
    return Math.max(0, Math.floor(widthUnits + COLUMN_EPSILON_UNITS));
}

export function textLines(text: string): string[] {
    return text.split(LINE_BREAK);
}

export function measureTextExtent(text: string, metrics: UiTextMetrics): TextExtent {
    const lines = textLines(text);
    let widthUnits = 0;
    for (const line of lines) widthUnits = Math.max(widthUnits, lineWidthUnits(line, metrics));
    return {widthUnits, lines: lines.length};
}
