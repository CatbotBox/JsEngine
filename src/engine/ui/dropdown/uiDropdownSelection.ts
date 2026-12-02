import {FIRST_ROW_INDEX, isRowIndex, NO_ROW_INDEX} from "../list/uiRowIndex";

export const NO_DROPDOWN_SELECTION = NO_ROW_INDEX;
export const FIRST_DROPDOWN_OPTION = FIRST_ROW_INDEX;

export function isDropdownOption(index: number, count: number): boolean {
    return isRowIndex(index, count);
}
