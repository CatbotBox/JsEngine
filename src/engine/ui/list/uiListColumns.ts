import type {UiListState} from "./uiListState";

export const SINGLE_LIST_COLUMN = 1;
export const NO_COLUMN_WIDTH = 0;

export function listColumnsOf(state: Readonly<Pick<UiListState, "columns">> | undefined): number {
    if (state === undefined || !Number.isFinite(state.columns)) return SINGLE_LIST_COLUMN;
    return Math.max(SINGLE_LIST_COLUMN, Math.floor(state.columns));
}

export function listColumnWidthOf(state: Readonly<Pick<UiListState, "columnWidth">> | undefined): number {
    if (state === undefined || !Number.isFinite(state.columnWidth)) return NO_COLUMN_WIDTH;
    return Math.max(NO_COLUMN_WIDTH, state.columnWidth);
}

export function listLineCount(rowCount: number, columns: number): number {
    return Math.ceil(rowCount / columns);
}

export function listLineOf(index: number, columns: number): number {
    return Math.floor(index / columns);
}
