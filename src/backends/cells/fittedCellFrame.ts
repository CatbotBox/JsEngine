import {Color} from "../../engine/rendering/color";
import {CHANNEL_MASK, GREEN_SHIFT, RED_SHIFT} from "../../engine/rendering/packedRgb";
import {TextColor} from "../../engine/rendering/textColor";
import {resolveTextColorRgb} from "../../engine/rendering/textColorPalette";
import {CellKind, NO_COLOR} from "./cellFrame";
import type {CellFrame} from "./cellFrame";

export interface CellCount {
    readonly width: number;
    readonly height: number;
}

interface Span {
    readonly from: number;
    readonly to: number;
}

const HALF_ROWS_PER_CELL = 2;
const LEAST_COVERED_PART = 0.5;
const UPPER_HALF_BLOCK = 0x2580;
const LOWER_HALF_BLOCK = 0x2584;

export function fittedCellFrame(frame: CellFrame, {width, height}: CellCount): CellFrame {
    const fitted = emptyCellFrame(frame, width, height);
    drawPicture(frame, fitted);
    for (const {from, to} of spansOf(frame.height, row => hasText(frame, row))) {
        const top = movedStart({from, to}, frame.height, height);
        for (let row = from; row < to; row++) drawText(frame, row, fitted, top + row - from);
    }
    return fitted;
}

function emptyCellFrame({backgroundStyle: {glyph, foreground, background}}: CellFrame, width: number, height: number): CellFrame {
    const cells = width * height;
    return {
        width,
        height,
        kind: new Uint8Array(cells).fill(CellKind.Background),
        glyph: new Uint32Array(cells),
        foreground: new Uint32Array(cells),
        background: new Uint32Array(cells),
        rgb: new Int32Array(cells),
        rgbTop: new Int32Array(cells),
        backgroundStyle: {glyph, foreground, background},
    };
}

function drawPicture(frame: CellFrame, fitted: CellFrame): void {
    const backdrop = backdropOf(frame), columns = sourceSpans(fitted.width, frame.width);
    const halfRows = sourceSpans(fitted.height * HALF_ROWS_PER_CELL, frame.height * HALF_ROWS_PER_CELL);
    for (let y = 0; y < fitted.height; y++) {
        const topHalf = halfRows[y * HALF_ROWS_PER_CELL], bottomHalf = halfRows[y * HALF_ROWS_PER_CELL + 1];
        for (let x = 0; x < fitted.width; x++) {
            const index = y * fitted.width + x, top = averageRgb(frame, columns[x], topHalf, backdrop), bottom = averageRgb(frame, columns[x], bottomHalf, backdrop);
            if (top === NO_COLOR && bottom === NO_COLOR) continue;
            if (top === bottom) {
                fitted.kind[index] = CellKind.Rgb;
                fitted.rgb[index] = top;
            } else drawHalves(fitted, index, top, bottom);
        }
    }
}

function drawHalves(fitted: CellFrame, index: number, top: Color, bottom: Color): void {
    const isTopOpen = top === NO_COLOR;
    fitted.kind[index] = CellKind.Text;
    fitted.glyph[index] = isTopOpen ? LOWER_HALF_BLOCK : UPPER_HALF_BLOCK;
    fitted.foreground[index] = TextColor.packedRgb(isTopOpen ? bottom : top);
    fitted.background[index] = isTopOpen || bottom === NO_COLOR ? fitted.backgroundStyle.background : TextColor.packedRgb(bottom);
}

function backdropOf({backgroundStyle: {background}}: CellFrame): Color {
    return resolveTextColorRgb(background, NO_COLOR);
}

function sourceSpans(length: number, sourceLength: number): readonly Span[] {
    return Array.from({length}, (_, index) => {
        const from = Math.floor(index * sourceLength / length);
        return {from, to: Math.max(from + 1, Math.floor((index + 1) * sourceLength / length))};
    });
}

function averageRgb(frame: CellFrame, columns: Span, halfRows: Span, backdrop: Color): Color {
    let red = 0, green = 0, blue = 0, drawn = 0, counted = 0;
    for (let halfRow = halfRows.from; halfRow < halfRows.to; halfRow++) {
        for (let column = columns.from; column < columns.to; column++) {
            const own = rgbAt(frame, column, halfRow), rgb = own === NO_COLOR ? backdrop : own;
            if (own !== NO_COLOR) drawn++;
            if (rgb === NO_COLOR) continue;
            red += (rgb >> RED_SHIFT) & CHANNEL_MASK;
            green += (rgb >> GREEN_SHIFT) & CHANNEL_MASK;
            blue += rgb & CHANNEL_MASK;
            counted++;
        }
    }
    const samples = (halfRows.to - halfRows.from) * (columns.to - columns.from);
    if (drawn === 0 || counted < samples * LEAST_COVERED_PART) return NO_COLOR;
    return Color.rgb(Math.round(red / counted), Math.round(green / counted), Math.round(blue / counted));
}

function rgbAt(frame: CellFrame, column: number, halfRow: number): number {
    const index = Math.floor(halfRow / HALF_ROWS_PER_CELL) * frame.width + column;
    switch (frame.kind[index]) {
        case CellKind.Rgb:
            return frame.rgb[index];
        case CellKind.RgbSplit:
            return halfRow % HALF_ROWS_PER_CELL === 0 ? frame.rgbTop[index] : frame.rgb[index];
        default:
            return NO_COLOR;
    }
}

function hasText(frame: CellFrame, row: number): boolean {
    return frame.kind.subarray(row * frame.width, (row + 1) * frame.width).includes(CellKind.Text);
}

function spansOf(length: number, isIn: (index: number) => boolean): Span[] {
    const spans: Span[] = [];
    let from = 0;
    for (let index = 0; index <= length; index++) {
        if (index < length && isIn(index)) continue;
        if (index > from) spans.push({from, to: index});
        from = index + 1;
    }
    return spans;
}

function movedStart({from, to}: Span, length: number, fittedLength: number): number {
    const kept = to - from, free = length - kept;
    return free === 0 ? 0 : Math.max(0, Math.round(from * (fittedLength - kept) / free));
}

function drawText(frame: CellFrame, row: number, fitted: CellFrame, fittedRow: number): void {
    if (fittedRow >= fitted.height) return;
    const start = row * frame.width;
    for (const {from, to} of spansOf(frame.width, column => frame.kind[start + column] === CellKind.Text)) {
        const left = movedStart({from, to}, frame.width, fitted.width), shown = Math.min(to - from, fitted.width - left);
        for (let column = 0; column < shown; column++) copyText(frame, start + from + column, fitted, fittedRow * fitted.width + left + column);
    }
}

function copyText(frame: CellFrame, index: number, fitted: CellFrame, fittedIndex: number): void {
    fitted.kind[fittedIndex] = CellKind.Text;
    fitted.glyph[fittedIndex] = frame.glyph[index];
    fitted.foreground[fittedIndex] = frame.foreground[index];
    fitted.background[fittedIndex] = frame.background[index];
}
