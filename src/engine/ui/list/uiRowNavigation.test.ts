import {describe, expect, test} from "../../testing/harness";
import {Key} from "../../input/key";
import {NO_ROW_INDEX} from "./uiRowIndex";
import {navigatedRow} from "./uiRowNavigation";

const COUNT = 10;
const LAST = COUNT - 1;
const PAGE_ROWS = 4;
const EMPTY = 0;

describe("navigatedRow", () => {
    test("keys stop at the ends, start at the first row when there is no current one, and move nowhere in an empty list", () => {
        const moved = (key: Key, current: number, count: number = COUNT) => navigatedRow(key, current, count, PAGE_ROWS);
        expect([moved(Key.Down, LAST), moved(Key.PageDown, LAST - 1), moved(Key.Up, 0), moved(Key.PageUp, 2)]).toEqual([LAST, LAST, 0, 0]);
        expect([moved(Key.Down, NO_ROW_INDEX), moved(Key.Up, NO_ROW_INDEX), moved(Key.PageDown, NO_ROW_INDEX)]).toEqual([0, 0, PAGE_ROWS]);
        expect([moved(Key.Down, 0, EMPTY), moved(Key.Left, 3)]).toEqual([undefined, undefined]);
    });
});
