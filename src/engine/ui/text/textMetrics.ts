import {glyphColumnsOf, wholeColumnsIn} from "./textColumns";
import {CARET_COLUMNS} from "./textFieldGeometry";
import type {UiTextPainter} from "./textPainter";

export const UI_PROSE_FACE = 0;
export const UI_HEADING_FACE = 1;

export interface UiTextMetrics {
    advanceOf(codePoint: number, face?: number): number;
    readonly caretUnits: number;
    readonly version?: number;
    readonly painter?: UiTextPainter;
}

export const COLUMN_METRICS: UiTextMetrics = {advanceOf: glyphColumnsOf, caretUnits: CARET_COLUMNS};

export function measuresColumns(metrics: UiTextMetrics): boolean {
    return metrics === COLUMN_METRICS;
}

export function visibleTextUnits(widthUnits: number, metrics: UiTextMetrics): number {
    return measuresColumns(metrics) ? wholeColumnsIn(widthUnits) : widthUnits;
}
