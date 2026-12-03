import {describe, expect, test} from "../../testing/harness";
import {CARET_COLUMNS, clampedFieldScroll, revealedFieldScroll, textFieldFitColumns} from "./textFieldGeometry";

describe("text field geometry", () => {
    test("a field fits the longer of its text and placeholder plus one caret column", () => {
        expect(textFieldFitColumns("abc", "name")).toBe(5);
        expect(textFieldFitColumns("", "")).toBe(1);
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
