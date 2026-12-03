import {describe, expect, test} from "../../testing/harness";
import {FAKE_CARET_UNITS, FAKE_TEXT_METRICS, NARROW_ADVANCE, WIDE_ADVANCE} from "../../testing/fakeTextMetrics";
import {CARET_COLUMNS, clampedFieldScroll, revealedFieldScroll, textFieldFitUnits} from "./textFieldGeometry";
import {COLUMN_METRICS} from "./textMetrics";

describe("text field geometry", () => {
    test("a field fits the longer of its text and placeholder plus one caret column", () => {
        expect(textFieldFitUnits("abc", "name", COLUMN_METRICS)).toBe(5);
        expect(textFieldFitUnits("", "", COLUMN_METRICS)).toBe(1);
        expect(textFieldFitUnits("iii", "W", FAKE_TEXT_METRICS)).toBe("iii".length * NARROW_ADVANCE + FAKE_CARET_UNITS);
        expect(textFieldFitUnits("i", "WW", FAKE_TEXT_METRICS)).toBe("WW".length * WIDE_ADVANCE + FAKE_CARET_UNITS);
    });

    test("scroll is clamped so the end of the text and the caret column after it fill the field", () => {
        expect(clampedFieldScroll(7, 10, 5, CARET_COLUMNS)).toBe(6);
        expect(clampedFieldScroll(3, 2, 5, CARET_COLUMNS)).toBe(0);
        expect(clampedFieldScroll(-2, 10, 5, CARET_COLUMNS)).toBe(0);
        expect(clampedFieldScroll(4, 10, 0, CARET_COLUMNS)).toBe(4);
    });

    test("revealing the caret scrolls the least that brings it into the visible columns", () => {
        expect(revealedFieldScroll(0, 3, 10, 5, CARET_COLUMNS)).toBe(0);
        expect(revealedFieldScroll(0, 7, 10, 5, CARET_COLUMNS)).toBe(3);
        expect(revealedFieldScroll(3, 10, 10, 5, CARET_COLUMNS)).toBe(6);
        expect(revealedFieldScroll(6, 2, 10, 5, CARET_COLUMNS)).toBe(2);
        expect(revealedFieldScroll(6, 4, 4, 5, CARET_COLUMNS)).toBe(0);
        expect(revealedFieldScroll(0, 4, 10, 0, CARET_COLUMNS)).toBe(4);
    });
});
