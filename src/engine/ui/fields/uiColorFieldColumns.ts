import {lineWidthUnits} from "../text/textColumns";
import type {UiTextMetrics} from "../text/textMetrics";
import type {UiColorFieldTheme} from "./uiColorFieldTheme";

export const HEX_COLOR_COLUMNS = 7;

const HEX_PREFIX = "#";
const HEX_DIGITS = "0123456789abcdef";
const HEX_DIGIT_COUNT = 6;

const NO_COLUMNS = 0;
const MIN_PICKER_UNITS = 1;

function wholeColumns(columns: number): number {
    return Number.isFinite(columns) ? Math.max(NO_COLUMNS, Math.floor(columns)) : NO_COLUMNS;
}

export function wholePickerUnits(units: number): number {
    return Number.isFinite(units) ? Math.max(MIN_PICKER_UNITS, Math.floor(units)) : MIN_PICKER_UNITS;
}

export function colorSwatchColumns(theme: Readonly<UiColorFieldTheme>): number {
    return wholeColumns(theme.swatchColumns);
}

export function colorHexLeftColumns(theme: Readonly<UiColorFieldTheme>): number {
    return colorSwatchColumns(theme) + wholeColumns(theme.swatchGap);
}

export function colorHexUnits(metrics: UiTextMetrics): number {
    let widestDigit = NO_COLUMNS;
    for (const digit of HEX_DIGITS) widestDigit = Math.max(widestDigit, metrics.advanceOf(digit.codePointAt(0)!));
    return lineWidthUnits(HEX_PREFIX, metrics) + HEX_DIGIT_COUNT * widestDigit;
}

export function colorFieldLeadingColumns(theme: Readonly<UiColorFieldTheme>, label: string, metrics: UiTextMetrics): number {
    const labelGap = label.length === 0 ? NO_COLUMNS : wholeColumns(theme.labelGap);
    const swatchAndHex = theme.showsHex ? colorHexLeftColumns(theme) + colorHexUnits(metrics) : colorSwatchColumns(theme);
    return swatchAndHex + labelGap;
}

export function pickerGapColumns(theme: Readonly<UiColorFieldTheme>): number {
    return wholeColumns(theme.partGap);
}
