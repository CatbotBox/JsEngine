import {describe, expect, test} from "../testing/harness";
import {Key} from "../input/key";
import {navigatedOption} from "./uiDropdownNavigation";
import {NO_DROPDOWN_SELECTION} from "./uiDropdownSelection";

const COUNT = 10;
const PAGE_ROWS = 4;
const LAST = COUNT - 1;

function moved(key: Key, current: number, count = COUNT): number | undefined {
    return navigatedOption(key, current, count, PAGE_ROWS);
}

describe("navigatedOption", () => {
    test("arrows step one option without wrapping at either end", () => {
        expect([moved(Key.Down, 3), moved(Key.Up, 3), moved(Key.Down, LAST), moved(Key.Up, 0)]).toEqual([4, 2, LAST, 0]);
    });

    test("Home and End jump to the ends and the page keys move a page, stopping at the ends", () => {
        expect([moved(Key.Home, 5), moved(Key.End, 5), moved(Key.PageDown, 3), moved(Key.PageUp, 5), moved(Key.PageDown, 8), moved(Key.PageUp, 2)])
            .toEqual([0, LAST, 3 + PAGE_ROWS, 5 - PAGE_ROWS, LAST, 0]);
    });

    test("with nothing selected the arrows land on the first option, and other keys or an empty list move nowhere", () => {
        expect([moved(Key.Down, NO_DROPDOWN_SELECTION), moved(Key.Up, NO_DROPDOWN_SELECTION), moved(Key.PageDown, NO_DROPDOWN_SELECTION)]).toEqual([0, 0, PAGE_ROWS]);
        expect([moved(Key.Left, 3), moved(Key.Down, 0, 0)]).toEqual([undefined, undefined]);
    });
});
