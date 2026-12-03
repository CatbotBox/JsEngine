import {TextColor} from "../../rendering/textColor";
import {UI_SIZE_MODES} from "../layout/flexStyle";
import {lineWidthUnits} from "../text/textColumns";
import {COLUMN_METRICS} from "../text/textMetrics";
import type {UiTextMetrics} from "../text/textMetrics";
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

export function widestDropdownLabelUnits(options: readonly string[], metrics: UiTextMetrics): number {
    let widest = NO_LABEL_COLUMNS;
    for (let i = 0; i < options.length; i++) widest = Math.max(widest, lineWidthUnits(options[i], metrics));
    return widest;
}

export function fitsWidestDropdownOption(size: Readonly<UiSize> | undefined): boolean {
    return size === undefined || size.widthMode === UI_SIZE_MODES.fit;
}

export function dropdownTrailingUnits(style: Readonly<UiDropdownTheme>, label: string, widestLabelUnits: number, metrics: UiTextMetrics): number {
    const labelUnits = lineWidthUnits(label, metrics);
    const reservedUnits = Math.max(labelUnits, widestLabelUnits);
    const gap = reservedUnits === NO_LABEL_COLUMNS ? NO_LABEL_GAP_COLUMNS : DROPDOWN_INDICATOR_GAP_COLUMNS;
    return reservedUnits - labelUnits + gap + lineWidthUnits(style.indicator, COLUMN_METRICS);
}

export function dropdownIndicatorColor(dropdown: Readonly<Pick<UiDropdown, "indicatorColor">>, style: Readonly<UiDropdownTheme>, labelForeground: TextColor): TextColor {
    if (!TextColor.isDefault(dropdown.indicatorColor)) return dropdown.indicatorColor;
    return TextColor.isDefault(style.indicatorColor) ? labelForeground : style.indicatorColor;
}
