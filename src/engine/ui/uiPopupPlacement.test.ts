import {describe, expect, test} from "../testing/harness";
import type {UiPopupPlacement} from "./uiPopup";
import {placePopup, UiPopupAnchorBox, UiPopupPosition} from "./uiPopupPlacement";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 20;
const POPUP_WIDTH = 12;
const POPUP_HEIGHT = 5;
const ANCHOR_WIDTH = 8;
const ANCHOR_HEIGHT = 1;

function anchorAt(left: number, top: number): UiPopupAnchorBox {
    return Object.assign(new UiPopupAnchorBox(), {left, top, right: left + ANCHOR_WIDTH, bottom: top + ANCHOR_HEIGHT});
}

function placed(placement: UiPopupPlacement, anchor: UiPopupAnchorBox, width = POPUP_WIDTH, height = POPUP_HEIGHT, screenHeight = SCREEN_HEIGHT): [number, number] {
    const position = placePopup(placement, anchor, width, height, SCREEN_WIDTH, screenHeight, new UiPopupPosition());
    return [position.x, position.y];
}

describe("placePopup", () => {
    test("a popup sits below its anchor, against the anchor's left edge", () => {
        expect(placed("below", anchorAt(3, 4))).toEqual([3, 5]);
    });

    test("a popup that would leave the bottom of the screen flips above its anchor", () => {
        const nearBottom = anchorAt(3, SCREEN_HEIGHT - 3);
        expect(placed("below", nearBottom)).toEqual([3, SCREEN_HEIGHT - 3 - POPUP_HEIGHT]);
    });

    test("a popup placed above sits over its anchor and flips below when the top of the screen is too close", () => {
        expect(placed("above", anchorAt(3, 10))).toEqual([3, 10 - POPUP_HEIGHT]);
        expect(placed("above", anchorAt(3, 2))).toEqual([3, 3]);
    });

    test("a popup that fits on neither side takes the roomier side and stays on screen", () => {
        const tall = 9, screenHeight = 12;
        expect(placed("below", anchorAt(0, 3), POPUP_WIDTH, tall, screenHeight)).toEqual([0, screenHeight - tall]);
        expect(placed("below", anchorAt(0, 7), POPUP_WIDTH, tall, screenHeight)).toEqual([0, 0]);
    });

    test("a popup is clamped back onto the screen horizontally, and one wider than the screen starts at its left edge", () => {
        expect(placed("below", anchorAt(SCREEN_WIDTH - 4, 4))).toEqual([SCREEN_WIDTH - POPUP_WIDTH, 5]);
        expect(placed("below", anchorAt(-3, 4))).toEqual([0, 5]);
        expect(placed("below", anchorAt(10, 4), SCREEN_WIDTH + 5)).toEqual([0, 5]);
    });
});
