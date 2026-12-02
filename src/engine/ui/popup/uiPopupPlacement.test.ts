import {describe, expect, test} from "../../testing/harness";
import type {UiPopupPlacement} from "./uiPopup";
import {isClippedAway, placePopup, placePopupAtPoint, placePopupRightOf, UiPopupAnchorBox, UiPopupPosition} from "./uiPopupPlacement";
import {UiRect} from "../node/uiRect";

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

function atPoint(x: number, y: number, width = POPUP_WIDTH, height = POPUP_HEIGHT, screenHeight = SCREEN_HEIGHT): [number, number] {
    const position = placePopupAtPoint(x, y, width, height, SCREEN_WIDTH, screenHeight, new UiPopupPosition());
    return [position.x, position.y];
}

function rightOf(anchor: UiPopupAnchorBox, width = POPUP_WIDTH): [number, number] {
    const position = placePopupRightOf(anchor, width, POPUP_HEIGHT, SCREEN_WIDTH, SCREEN_HEIGHT, new UiPopupPosition());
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

describe("placePopupAtPoint", () => {
    test("a popup starts at the point and ends at it on the side where it does not fit, like an OS context menu", () => {
        expect(atPoint(6, 4)).toEqual([6, 4]);
        expect(atPoint(SCREEN_WIDTH - 3, 4)).toEqual([SCREEN_WIDTH - 3 - POPUP_WIDTH, 4]);
        expect(atPoint(6, SCREEN_HEIGHT - 2)).toEqual([6, SCREEN_HEIGHT - 2 - POPUP_HEIGHT]);
        expect(atPoint(SCREEN_WIDTH, SCREEN_HEIGHT)).toEqual([SCREEN_WIDTH - POPUP_WIDTH, SCREEN_HEIGHT - POPUP_HEIGHT]);
    });

    test("a popup that fits on neither side takes the roomier side and stays on screen", () => {
        const tall = 9, screenHeight = 12;
        expect(atPoint(0, 5, POPUP_WIDTH, tall, screenHeight)).toEqual([0, screenHeight - tall]);
        expect(atPoint(0, 7, POPUP_WIDTH, tall, screenHeight)).toEqual([0, 0]);
        expect(atPoint(10, 0, SCREEN_WIDTH + 5)).toEqual([0, 0]);
    });
});

describe("placePopupRightOf", () => {
    test("a popup starts at the anchor's right edge and top, and flips to end at its left edge when it does not fit", () => {
        expect(rightOf(anchorAt(3, 4))).toEqual([3 + ANCHOR_WIDTH, 4]);
        const nearRight = anchorAt(SCREEN_WIDTH - ANCHOR_WIDTH - 2, 4);
        expect(rightOf(nearRight)).toEqual([nearRight.left - POPUP_WIDTH, 4]);
    });

    test("a popup shifts up to stay on screen, and one fitting on neither side takes the roomier side", () => {
        expect(rightOf(anchorAt(3, SCREEN_HEIGHT - 2))).toEqual([3 + ANCHOR_WIDTH, SCREEN_HEIGHT - POPUP_HEIGHT]);
        const wide = 20;
        expect(rightOf(anchorAt(14, 4), wide)).toEqual([SCREEN_WIDTH - wide, 4]);
        expect(rightOf(anchorAt(17, 4), wide)).toEqual([0, 4]);
    });
});

describe("isClippedAway", () => {
    function rectIn(x: number, y: number, width: number, height: number): UiRect {
        return Object.assign(new UiRect(), {x, y, width, height, clipLeft: 0, clipTop: 0, clipRight: SCREEN_WIDTH, clipBottom: SCREEN_HEIGHT});
    }

    test("a box is clipped away only when no part of it is inside its clip", () => {
        expect([rectIn(2, 2, ANCHOR_WIDTH, ANCHOR_HEIGHT), rectIn(-4, 2, ANCHOR_WIDTH, ANCHOR_HEIGHT), rectIn(2, SCREEN_HEIGHT - 0.5, ANCHOR_WIDTH, ANCHOR_HEIGHT)].map(isClippedAway))
            .toEqual([false, false, false]);
        expect([rectIn(-ANCHOR_WIDTH, 2, ANCHOR_WIDTH, ANCHOR_HEIGHT), rectIn(SCREEN_WIDTH, 2, ANCHOR_WIDTH, ANCHOR_HEIGHT), rectIn(2, -ANCHOR_HEIGHT, ANCHOR_WIDTH, ANCHOR_HEIGHT), rectIn(2, SCREEN_HEIGHT, ANCHOR_WIDTH, ANCHOR_HEIGHT)].map(isClippedAway))
            .toEqual([true, true, true, true]);
    });

    test("a box with no area, such as one never laid out, does not count as clipped away", () => {
        expect([isClippedAway(new UiRect()), isClippedAway(rectIn(SCREEN_WIDTH, 2, 0, ANCHOR_HEIGHT))]).toEqual([false, false]);
    });
});
