import {describe, expect, test} from "../../testing/harness";
import {MIN_SCROLLBAR_THUMB_UNITS, revealScrollDelta, scrollbarThumbLength, scrollbarThumbStart} from "./scrollbarGeometry";

const TRACK_START = 2;
const TRACK = 4;
const VIEWPORT = 4;
const CONTENT = 10;
const MAX_SCROLL = CONTENT - VIEWPORT;

describe("scrollbar geometry", () => {
    test("the thumb is the viewport's share of the track in whole units, at least one, the whole track without overflow", () => {
        expect(scrollbarThumbLength(TRACK, VIEWPORT, CONTENT)).toBe(2);
        expect(scrollbarThumbLength(TRACK, VIEWPORT, 1000)).toBe(MIN_SCROLLBAR_THUMB_UNITS);
        expect(scrollbarThumbLength(TRACK, VIEWPORT, VIEWPORT)).toBe(TRACK);
    });

    test("the thumb sits along the track in proportion to the offset over the scroll range", () => {
        const thumb = scrollbarThumbLength(TRACK, VIEWPORT, CONTENT);
        expect(scrollbarThumbStart(TRACK_START, TRACK, thumb, 0, MAX_SCROLL)).toBe(TRACK_START);
        expect(scrollbarThumbStart(TRACK_START, TRACK, thumb, MAX_SCROLL / 2, MAX_SCROLL)).toBe(TRACK_START + 1);
        expect(scrollbarThumbStart(TRACK_START, TRACK, thumb, MAX_SCROLL, MAX_SCROLL)).toBe(TRACK_START + TRACK - thumb);
        expect(scrollbarThumbStart(TRACK_START, TRACK, TRACK, 0, 0)).toBe(TRACK_START);
    });

    test("revealing a span moves it the least distance into the view, start first when it does not fit", () => {
        expect(revealScrollDelta(1, 2, 0, 4)).toBe(0);
        expect(revealScrollDelta(-3, -2, 0, 4)).toBe(-3);
        expect(revealScrollDelta(6, 7, 0, 4)).toBe(3);
        expect(revealScrollDelta(2, 9, 0, 4)).toBe(2);
    });
});
