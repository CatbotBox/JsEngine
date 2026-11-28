export const NO_DROPDOWN_SELECTION = -1;
export const FIRST_DROPDOWN_OPTION = 0;

export function isDropdownOption(index: number, count: number): boolean {
    return Number.isInteger(index) && index >= FIRST_DROPDOWN_OPTION && index < count;
}
