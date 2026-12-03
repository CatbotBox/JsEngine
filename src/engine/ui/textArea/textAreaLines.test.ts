import {describe, expect, test} from "../../testing/harness";
import {FAKE_TEXT_METRICS, NARROW_ADVANCE, WIDE_ADVANCE} from "../../testing/fakeTextMetrics";
import {storeCodePoints} from "../text/codePoints";
import {COLUMN_METRICS} from "../text/textMetrics";
import {clampedLine, indexNearUnitsOnLine, lineEndOf, lineOfIndex, storeLineStarts, unitsBeforeIndex, verticalMoveTarget, widestLineUnits} from "./textAreaLines";
import {clampedScrollRows, revealedScrollRows, wholeRowsIn} from "./textAreaScroll";

function codePointsOf(text: string): number[] {
    const codePoints: number[] = [];
    storeCodePoints(text, codePoints);
    return codePoints;
}

describe("text area lines", () => {
    test("line starts follow each line feed, an empty text and a trailing line feed both count their last empty line", () => {
        expect(storeLineStarts(codePointsOf("ab\ncde\n\nf"), [])).toEqual([0, 3, 7, 8]);
        expect(storeLineStarts(codePointsOf(""), [])).toEqual([0]);
        expect(storeLineStarts(codePointsOf("ab\n"), [])).toEqual([0, 3]);
    });

    test("a line ends at its line feed or the end of the text, and an index belongs to the last line starting at or before it", () => {
        const codePoints = codePointsOf("ab\ncde\n\nf"), starts = storeLineStarts(codePoints, []);
        expect([0, 1, 2, 3].map(line => lineEndOf(codePoints, starts, line))).toEqual([2, 6, 7, 9]);
        expect([0, 2, 3, 6, 7, 8, 9].map(index => lineOfIndex(starts, index))).toEqual([0, 0, 1, 1, 2, 3, 3]);
        expect([clampedLine(starts, -2), clampedLine(starts, 9)]).toEqual([0, 3]);
    });

    test("units before an index and the widest line are measured with the metrics", () => {
        const codePoints = codePointsOf("iW\nWWW\ni"), starts = storeLineStarts(codePoints, []);
        expect(unitsBeforeIndex(codePoints, starts[0], 2, FAKE_TEXT_METRICS)).toBe(NARROW_ADVANCE + WIDE_ADVANCE);
        expect(widestLineUnits(codePoints, starts, FAKE_TEXT_METRICS)).toBe(3 * WIDE_ADVANCE);
        expect(widestLineUnits(codePoints, starts, COLUMN_METRICS)).toBe(3);
    });

    test("a vertical move lands on the boundary nearest the goal on the next line, and runs past the first or last line to the text's ends", () => {
        const codePoints = codePointsOf("abcdef\nab\nabcd"), starts = storeLineStarts(codePoints, []);
        expect(verticalMoveTarget(codePoints, starts, 5, 5, 1, COLUMN_METRICS, [])).toBe(9);
        expect(verticalMoveTarget(codePoints, starts, 9, 5, 1, COLUMN_METRICS, [])).toBe(14);
        expect(verticalMoveTarget(codePoints, starts, 12, 2, -1, COLUMN_METRICS, [])).toBe(9);
        expect(verticalMoveTarget(codePoints, starts, 3, 3, -1, COLUMN_METRICS, [])).toBe(0);
        expect(verticalMoveTarget(codePoints, starts, 12, 2, 1, COLUMN_METRICS, [])).toBe(codePoints.length);
        expect(indexNearUnitsOnLine(codePoints, starts, 0, 2.4, COLUMN_METRICS, [])).toBe(2);
        const proportional = codePointsOf("WWW\niii"), proportionalStarts = storeLineStarts(proportional, []);
        expect(verticalMoveTarget(proportional, proportionalStarts, 1, WIDE_ADVANCE, 1, FAKE_TEXT_METRICS, [])).toBe(4 + WIDE_ADVANCE / NARROW_ADVANCE);
    });
});

describe("text area scrolling", () => {
    test("visible rows are whole rows, at least one", () => {
        expect([wholeRowsIn(3), wholeRowsIn(2.99999), wholeRowsIn(2.5), wholeRowsIn(0)]).toEqual([3, 3, 2, 1]);
    });

    test("the row scroll stays within the lines and moves just far enough to show the caret's line", () => {
        expect(clampedScrollRows(5, 6, 3)).toBe(3);
        expect(clampedScrollRows(2, 2, 3)).toBe(0);
        expect(revealedScrollRows(0, 4, 6, 3)).toBe(2);
        expect(revealedScrollRows(3, 1, 6, 3)).toBe(1);
        expect(revealedScrollRows(1, 2, 6, 3)).toBe(1);
    });
});
