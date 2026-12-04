import {describe, expect, test} from "../../testing/harness";
import {codeUnitLength, codeUnitOffsetAtIndex, storeCodePoints} from "./codePoints";
import {boundaryNearUnits, glyphIndexAtUnits, glyphOffsets, offsetsWidth} from "./glyphOffsets";
import {glyphColumnsOf} from "./textColumns";
import {CARET_COLUMNS} from "./textFieldGeometry";
import {COLUMN_METRICS} from "./textMetrics";
import {HALF} from "../../math/units";

const SAMPLES = ["", "plain words", "héllo wörld", "a\u{1F600}b\u{1F680}\u{1F600}", "漢字 and \u{20BB7} mixed", "\u{1F600}\u{1F600}\u{1F600}"];
const PROBE_STEP_UNITS = 0.25;
const PROBE_MARGIN_UNITS = 2;

function columnsBeforeReference(codePoints: readonly number[], index: number): number {
    let columns = 0;
    for (let i = 0; i < index; i++) columns += glyphColumnsOf(codePoints[i]);
    return columns;
}

function boundaryNearColumnReference(codePoints: readonly number[], column: number): number {
    let start = 0;
    for (let i = 0; i < codePoints.length; i++) {
        const end = start + glyphColumnsOf(codePoints[i]);
        if (column < (start + end) * HALF) return i;
        start = end;
    }
    return codePoints.length;
}

function glyphIndexAtColumnReference(codePoints: readonly number[], column: number): number {
    let end = 0;
    for (let i = 0; i < codePoints.length; i++) {
        end += glyphColumnsOf(codePoints[i]);
        if (column < end) return i;
    }
    return codePoints.length - 1;
}

function codeUnitOffsetAtColumnReference(text: string, column: number): number {
    let i = 0;
    for (let columns = 0; i < text.length && columns < column;) {
        const codePoint = text.codePointAt(i)!;
        columns += glyphColumnsOf(codePoint);
        i += codeUnitLength(codePoint);
    }
    return i;
}

function lineColumnsReference(line: string): number {
    let columns = 0;
    for (const glyph of line) columns += glyphColumnsOf(glyph.codePointAt(0)!);
    return columns;
}

function codePointsOf(text: string): number[] {
    const codePoints: number[] = [];
    storeCodePoints(text, codePoints);
    return codePoints;
}

describe("COLUMN_METRICS", () => {
    test("offsets are the old column prefix sums and the last one is the old line width", () => {
        for (const text of SAMPLES) {
            const codePoints = codePointsOf(text);
            const offsets = glyphOffsets(codePoints, COLUMN_METRICS, []);
            expect(offsets).toEqual(codePoints.map((_, index) => columnsBeforeReference(codePoints, index)).concat(columnsBeforeReference(codePoints, codePoints.length)));
            expect(offsetsWidth(offsets)).toBe(lineColumnsReference(text));
        }
    });

    test("hit testing and word picking match the old column functions at every quarter column", () => {
        for (const text of SAMPLES) {
            const codePoints = codePointsOf(text);
            const offsets = glyphOffsets(codePoints, COLUMN_METRICS, []);
            for (let units = -PROBE_MARGIN_UNITS; units <= codePoints.length + PROBE_MARGIN_UNITS; units += PROBE_STEP_UNITS) {
                expect(boundaryNearUnits(offsets, units)).toBe(boundaryNearColumnReference(codePoints, units));
                expect(glyphIndexAtUnits(offsets, units)).toBe(glyphIndexAtColumnReference(codePoints, units));
            }
        }
    });

    test("code unit offsets by index match the old offsets by column, so astral characters are never split", () => {
        for (const text of SAMPLES) {
            const count = codePointsOf(text).length;
            for (let index = 0; index <= count + PROBE_MARGIN_UNITS; index++) expect(codeUnitOffsetAtIndex(text, index)).toBe(codeUnitOffsetAtColumnReference(text, index));
        }
    });

    test("the caret keeps its old width of one column", () => {
        expect(COLUMN_METRICS.caretUnits).toBe(CARET_COLUMNS);
    });
});
