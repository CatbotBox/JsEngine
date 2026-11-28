import {TextColor} from "../rendering/textColor";
import {lineColumns} from "./text/textColumns";
import type {UiDropdown} from "./uiDropdown";
import {isDropdownOption} from "./uiDropdownSelection";
import type {UiDropdownStyle} from "./uiDropdownStyle";

export const DROPDOWN_INDICATOR_GAP_COLUMNS = 1;

const NO_LABEL = "";
const NO_LABEL_GAP_COLUMNS = 0;

export interface UiDropdownChoices {
    readonly options: readonly string[];
    readonly selected: number;
}

export function selectedDropdownLabel(dropdown: UiDropdownChoices): string {
    return isDropdownOption(dropdown.selected, dropdown.options.length) ? dropdown.options[dropdown.selected] : NO_LABEL;
}

export function dropdownTrailingColumns(style: Readonly<UiDropdownStyle>, label: string): number {
    const gap = label.length === 0 ? NO_LABEL_GAP_COLUMNS : DROPDOWN_INDICATOR_GAP_COLUMNS;
    return lineColumns(style.indicator) + gap;
}

export function dropdownIndicatorColor(dropdown: Readonly<Pick<UiDropdown, "indicatorColor">>, style: Readonly<UiDropdownStyle>, labelForeground: TextColor): TextColor {
    if (!TextColor.isDefault(dropdown.indicatorColor)) return dropdown.indicatorColor;
    return TextColor.isDefault(style.indicatorColor) ? labelForeground : style.indicatorColor;
}
