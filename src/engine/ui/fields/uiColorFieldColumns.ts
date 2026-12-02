import type {UiColorFieldTheme} from "./uiColorFieldTheme";

export const HEX_COLOR_COLUMNS = 7;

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

export function colorFieldLeadingColumns(theme: Readonly<UiColorFieldTheme>, label: string): number {
    const labelGap = label.length === 0 ? NO_COLUMNS : wholeColumns(theme.labelGap);
    return colorHexLeftColumns(theme) + HEX_COLOR_COLUMNS + labelGap;
}

export function pickerGapColumns(theme: Readonly<UiColorFieldTheme>): number {
    return wholeColumns(theme.partGap);
}
