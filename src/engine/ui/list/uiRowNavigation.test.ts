import {describe, expect, test} from "../../testing/harness";
import {Key} from "../../input/key";
import {NO_ROW_INDEX} from "./uiRowIndex";
import {navigatedRow} from "./uiRowNavigation";

const COUNT = 10;
const PAGE_ROWS = 4;
const LAST = COUNT - 1;

function moved(key: Key, current: number, count = COUNT): number | undefined {
    return navigatedRow(key, current, count, PAGE_ROWS);
}

describe("navigatedRow", () => {
    test("arrows step one row without wrapping at either end", () => {
        expect([moved(Key.Down, 3), moved(Key.Up, 3), moved(Key.Down, LAST), moved(Key.Up, 0)]).toEqual([4, 2, LAST, 0]);
    });

    test("Home and End jump to the ends and the page keys move a page, stopping at the ends", () => {
        expect([moved(Key.Home, 5), moved(Key.End, 5), moved(Key.PageDown, 3), moved(Key.PageUp, 5), moved(Key.PageDown, 8), moved(Key.PageUp, 2)])
            .toEqual([0, LAST, 3 + PAGE_ROWS, 5 - PAGE_ROWS, LAST, 0]);
    });

    test("with no current row the arrows land on the first row, and other keys or an empty list move nowhere", () => {
        expect([moved(Key.Down, NO_ROW_INDEX), moved(Key.Up, NO_ROW_INDEX), moved(Key.PageDown, NO_ROW_INDEX)]).toEqual([0, 0, PAGE_ROWS]);
        expect([moved(Key.Left, 3), moved(Key.Down, 0, 0)]).toEqual([undefined, undefined]);
    });
});
