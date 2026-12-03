import {lineWidthUnits, textLines} from "./textColumns";
import type {UiTextMetrics} from "./textMetrics";

const WORD_SEPARATOR = " ";
const SPACE_CODE_POINT = 0x20;
const MIN_WRAP_UNITS = 1;

function hardBrokenPieces(word: string, widthUnits: number, metrics: UiTextMetrics): string[] {
    const pieces: string[] = [];
    let piece = "";
    let pieceUnits = 0;
    for (const glyph of word) {
        const advance = metrics.advanceOf(glyph.codePointAt(0)!);
        if (pieceUnits + advance > widthUnits && piece.length > 0) {
            pieces.push(piece);
            piece = "";
            pieceUnits = 0;
        }
        piece += glyph;
        pieceUnits += advance;
    }
    pieces.push(piece);
    return pieces;
}

function wrapParagraph(paragraph: string, widthUnits: number, metrics: UiTextMetrics, out: string[]): void {
    const words = paragraph.split(WORD_SEPARATOR).filter(word => word.length > 0);
    const gap = metrics.advanceOf(SPACE_CODE_POINT);
    let line = "";
    let lineWidth = 0;
    for (const word of words) {
        const wordUnits = lineWidthUnits(word, metrics);
        if (lineWidth > 0 && lineWidth + gap + wordUnits <= widthUnits) {
            line += WORD_SEPARATOR + word;
            lineWidth += gap + wordUnits;
            continue;
        }
        if (lineWidth > 0) out.push(line);
        const pieces = wordUnits > widthUnits ? hardBrokenPieces(word, widthUnits, metrics) : [word];
        for (let i = 0; i < pieces.length - 1; i++) out.push(pieces[i]);
        line = pieces[pieces.length - 1];
        lineWidth = lineWidthUnits(line, metrics);
    }
    out.push(line);
}

export function wrapTextLines(text: string, widthUnits: number, metrics: UiTextMetrics): string[] {
    const width = Math.max(MIN_WRAP_UNITS, widthUnits);
    const lines: string[] = [];
    for (const paragraph of textLines(text)) wrapParagraph(paragraph, width, metrics, lines);
    return lines;
}
