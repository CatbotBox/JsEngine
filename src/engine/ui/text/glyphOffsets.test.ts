import {describe, expect, test} from "../../testing/harness";
import {FAKE_TEXT_METRICS} from "../../testing/fakeTextMetrics";
import {codeUnitOffsetAtIndex, storeCodePoints} from "./codePoints";
import {boundaryNearUnits, glyphIndexAtUnits, glyphOffsets, offsetsWidth} from "./glyphOffsets";
import {COLLAPSE_SELECTION, TextEditing} from "./textEditing";

function offsetsOf(text: string): number[] {
    const codePoints: number[] = [];
    storeCodePoints(text, codePoints);
    return glyphOffsets(codePoints, FAKE_TEXT_METRICS, []);
}

describe("glyph offsets under proportional metrics", () => {
    test("offsets are prefix sums of each glyph's advance, so a caret sits at the sum before its index", () => {
        const offsets = offsetsOf("iWa\u{1F600}");
        expect(offsets).toEqual([0, 0.5, 2, 3, 4]);
        expect(offsetsWidth(offsets)).toBe(4);
        expect(offsetsWidth(offsetsOf(""))).toBe(0);
    });

    test("a click lands on the boundary nearest to it, splitting each glyph at its own midpoint", () => {
        const offsets = offsetsOf("iWa");
        expect([0.2, 0.25, 0.3, 1.2, 1.25, 1.3, 2.4, 2.5, 9, -1].map(units => boundaryNearUnits(offsets, units))).toEqual([0, 1, 1, 1, 2, 2, 2, 3, 3, 0]);
    });

    test("a code point index maps to its code unit offset, clamped to the text, so an astral character is never split", () => {
        expect([0, 1, 2, 3, 9].map(index => codeUnitOffsetAtIndex("a\u{1F600}b", index))).toEqual([0, 1, 3, 4, 4]);
    });

    test("a double click selects the word under the glyph it hits, measured by advances", () => {
        const offsets = offsetsOf("iW Wi..");
        expect([0.4, 0.6, 1.9, 2.1, 2.6, 4.1, 4.6, 5.5, 99, -5].map(units => glyphIndexAtUnits(offsets, units))).toEqual([0, 1, 1, 2, 2, 3, 4, 5, 6, 0]);
        const model = new TextEditing();
        model.reset("iW Wi..");
        model.selectWordAt(glyphIndexAtUnits(offsets, 3.5));
        expect([model.anchor, model.caret]).toEqual([3, 5]);
        model.placeCaretAt(boundaryNearUnits(offsets, 1.3), COLLAPSE_SELECTION);
        expect(model.caret).toBe(2);
    });
});
