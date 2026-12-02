import {TextColor} from "../../rendering/textColor";
import {UI_SIZE_MODES} from "../layout/flexStyle";
import {lineColumns} from "../text/textColumns";
import type {UiDropdown} from "./uiDropdown";
import {isDropdownOption} from "./uiDropdownSelection";
import type {UiDropdownTheme} from "./uiDropdownTheme";
import type {UiSize} from "../node/uiSize";
import {MIXED_VALUE_TEXT} from "../node/uiState";

export const DROPDOWN_INDICATOR_GAP_COLUMNS = 1;

const NO_LABEL = "";
const NO_LABEL_GAP_COLUMNS = 0;
const NO_LABEL_COLUMNS = 0;

export interface UiDropdownChoices {
    readonly options: readonly string[];
    readonly selected: number;
    readonly mixed: boolean;
}

export function selectedDropdownLabel(dropdown: UiDropdownChoices): string {
    if (dropdown.mixed) return MIXED_VALUE_TEXT;
    return isDropdownOption(dropdown.selected, dropdown.options.length) ? dropdown.options[dropdown.selected] : NO_LABEL;
}

export function widestDropdownLabelColumns(options: readonly string[]): number {
    let widest = NO_LABEL_COLUMNS;
    for (let i = 0; i < options.length; i++) widest = Math.max(widest, lineColumns(options[i]));
    return widest;
}

export function fitsWidestDropdownOption(size: Readonly<UiSize> | undefined): boolean {
    return size === undefined || size.widthMode === UI_SIZE_MODES.fit;
}

export function dropdownTrailingColumns(style: Readonly<UiDropdownTheme>, label: string, widestLabelColumns: number): number {
    const labelColumns = lineColumns(label);
    const reservedColumns = Math.max(labelColumns, widestLabelColumns);
    const gap = reservedColumns === NO_LABEL_COLUMNS ? NO_LABEL_GAP_COLUMNS : DROPDOWN_INDICATOR_GAP_COLUMNS;
    return reservedColumns - labelColumns + gap + lineColumns(style.indicator);
}

export function dropdownIndicatorColor(dropdown: Readonly<Pick<UiDropdown, "indicatorColor">>, style: Readonly<UiDropdownTheme>, labelForeground: TextColor): TextColor {
    if (!TextColor.isDefault(dropdown.indicatorColor)) return dropdown.indicatorColor;
    return TextColor.isDefault(style.indicatorColor) ? labelForeground : style.indicatorColor;
}
