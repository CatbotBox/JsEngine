import {glyphColumnsOf, wholeColumnsIn} from "./textColumns";
import {CARET_COLUMNS} from "./textFieldGeometry";

export interface UiTextMetrics {
    advanceOf(codePoint: number): number;
    readonly caretUnits: number;
    readonly version?: number;
}

export const COLUMN_METRICS: UiTextMetrics = {advanceOf: glyphColumnsOf, caretUnits: CARET_COLUMNS};

export function measuresColumns(metrics: UiTextMetrics): boolean {
    return metrics === COLUMN_METRICS;
}

export function visibleTextUnits(widthUnits: number, metrics: UiTextMetrics): number {
    return measuresColumns(metrics) ? wholeColumnsIn(widthUnits) : widthUnits;
}
