import {glyphColumnsOf} from "./textColumns";
import {CARET_COLUMNS} from "./textFieldGeometry";

export interface UiTextMetrics {
    advanceOf(codePoint: number): number;
    readonly caretUnits: number;
}

export const COLUMN_METRICS: UiTextMetrics = {advanceOf: glyphColumnsOf, caretUnits: CARET_COLUMNS};
