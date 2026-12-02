import {describe, expect, test} from "../../testing/harness";
import {Key} from "../../input/key";
import {navigatedCell} from "./uiCellNavigation";
import {NO_ROW_INDEX} from "./uiRowIndex";

const COUNT = 10;
const LAST = COUNT - 1;
const PAGE_ROWS = 4;
const COLUMNS = 4;
const SINGLE_COLUMN = 1;
const LONG_COUNT = 100;
const SHORT_PAGE_ROWS = 2;

function inGrid(key: Key, current: number): number | undefined {
    return navigatedCell(key, current, COUNT, PAGE_ROWS, COLUMNS);
}

describe("navigatedCell", () => {
    test("left and right step one item, up and down a whole line, staying put on the first line", () => {
        expect([inGrid(Key.Right, 5), inGrid(Key.Left, 5), inGrid(Key.Down, 1), inGrid(Key.Up, 5), inGrid(Key.Up, 2), inGrid(Key.Left, 0), inGrid(Key.Right, LAST)])
            .toEqual([6, 4, 5, 1, 2, 0, LAST]);
    });

    test("down into a partly filled last line lands on the last item, and down on the last line stays put", () => {
        expect([inGrid(Key.Down, 7), inGrid(Key.Down, LAST), inGrid(Key.Down, 8)]).toEqual([LAST, LAST, 8]);
    });

    test("the page keys move whole pages of lines, Home and End jump to the ends", () => {
        expect([inGrid(Key.PageDown, 0), inGrid(Key.PageUp, LAST), inGrid(Key.Home, 5), inGrid(Key.End, 5)]).toEqual([LAST, 0, 0, LAST]);
        expect(navigatedCell(Key.PageDown, 1, LONG_COUNT, SHORT_PAGE_ROWS, COLUMNS)).toBe(1 + SHORT_PAGE_ROWS * COLUMNS);
    });

    test("with no current item every arrow lands on the first item", () => {
        expect([inGrid(Key.Right, NO_ROW_INDEX), inGrid(Key.Left, NO_ROW_INDEX), inGrid(Key.Down, NO_ROW_INDEX), inGrid(Key.Up, NO_ROW_INDEX)]).toEqual([0, 0, 0, 0]);
    });

    test("in one column it moves like a list row and leaves left and right alone", () => {
        expect([navigatedCell(Key.Down, 3, COUNT, PAGE_ROWS, SINGLE_COLUMN), navigatedCell(Key.Left, 3, COUNT, PAGE_ROWS, SINGLE_COLUMN)]).toEqual([4, undefined]);
    });
});
