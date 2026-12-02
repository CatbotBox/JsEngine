import {Key} from "../../input/key";
import {listLineOf, SINGLE_LIST_COLUMN} from "./uiListColumns";
import {FIRST_ROW_INDEX} from "./uiRowIndex";
import {navigatedRow} from "./uiRowNavigation";

const STEP = 1;

function steppedDown(from: number, last: number, columns: number): number {
    if (from + columns <= last) return from + columns;
    return listLineOf(from, columns) < listLineOf(last, columns) ? last : from;
}

export function navigatedCell(key: Key, current: number, count: number, pageRows: number, columns: number): number | undefined {
    if (columns <= SINGLE_LIST_COLUMN || count === 0) return navigatedRow(key, current, count, pageRows);
    const last = count - 1;
    const from = Math.min(current, last);
    const unplaced = from < FIRST_ROW_INDEX;
    switch (key) {
        case Key.Up:
            return unplaced ? FIRST_ROW_INDEX : from - columns >= FIRST_ROW_INDEX ? from - columns : from;
        case Key.Down:
            return unplaced ? FIRST_ROW_INDEX : steppedDown(from, last, columns);
        case Key.Left:
            return Math.max(FIRST_ROW_INDEX, from - STEP);
        case Key.Right:
            return Math.min(last, Math.max(FIRST_ROW_INDEX, from + STEP));
        case Key.PageUp:
            return Math.max(FIRST_ROW_INDEX, from - pageRows * columns);
        case Key.PageDown:
            return Math.min(last, Math.max(FIRST_ROW_INDEX, from) + pageRows * columns);
        default:
            return navigatedRow(key, current, count, pageRows);
    }
}
