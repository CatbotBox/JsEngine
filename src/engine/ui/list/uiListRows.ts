import {DEFAULT_LIST_ROW_HEIGHT_UNITS} from "./uiList";
import type {UiList} from "./uiList";

export const PARTLY_SHOWN_ROWS = 1;
export const OVERSCANNED_SIDES = 2;
export const MIN_PAGE_ROWS = 1;

const NO_ROWS = 0;

function wholeCountOf(value: number): number {
    return Number.isFinite(value) ? Math.max(NO_ROWS, Math.floor(value)) : NO_ROWS;
}

export function listRowCountOf(list: Readonly<Pick<UiList, "rowCount">>): number {
    return wholeCountOf(list.rowCount);
}

export function listRowHeightOf(list: Readonly<Pick<UiList, "rowHeight">>): number {
    return Number.isFinite(list.rowHeight) && list.rowHeight > 0 ? list.rowHeight : DEFAULT_LIST_ROW_HEIGHT_UNITS;
}

export function listOverscanRowsOf(list: Readonly<Pick<UiList, "overscanRows">>): number {
    return wholeCountOf(list.overscanRows);
}

export function viewportRowCapacity(rowHeight: number, viewportHeight: number, overscanRows: number): number {
    const shown = Math.ceil(Math.max(0, viewportHeight) / rowHeight) + PARTLY_SHOWN_ROWS;
    return shown + OVERSCANNED_SIDES * overscanRows;
}

export function pooledRowCount(rowCount: number, rowHeight: number, viewportHeight: number, overscanRows: number): number {
    return Math.min(rowCount, viewportRowCapacity(rowHeight, viewportHeight, overscanRows));
}

export function firstPooledRow(scrollY: number, rowHeight: number, overscanRows: number, rowCount: number, pooled: number): number {
    const firstShown = Math.floor(Math.max(0, scrollY) / rowHeight);
    return Math.max(NO_ROWS, Math.min(firstShown - overscanRows, rowCount - pooled));
}

export function pooledRowIndex(slot: number, first: number, pooled: number): number {
    return first + ((slot - first) % pooled + pooled) % pooled;
}

export function pageRowsOf(viewportHeight: number, rowHeight: number): number {
    return Math.max(MIN_PAGE_ROWS, Math.floor(viewportHeight / rowHeight));
}
