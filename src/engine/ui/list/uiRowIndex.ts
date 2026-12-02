export const NO_ROW_INDEX = -1;
export const FIRST_ROW_INDEX = 0;

export function isRowIndex(index: number, count: number): boolean {
    return Number.isInteger(index) && index >= FIRST_ROW_INDEX && index < count;
}
