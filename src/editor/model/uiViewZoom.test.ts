import {describe, expect, test} from "../../engine/testing/harness";
import {MAX_UI_VIEW_ZOOM, MIN_UI_VIEW_ZOOM, UI_VIEW_ZOOM_STEP, uiViewZoomAfter, uiViewZoomText} from "./uiViewZoom";

const MANY_NOTCHES = 100;

describe("the UI view's zoom steps", () => {
    test("a notch changes the zoom by one step, within the limits", () => {
        expect([uiViewZoomAfter(1, 1), uiViewZoomAfter(1, -1)]).toEqual([UI_VIEW_ZOOM_STEP, 1 / UI_VIEW_ZOOM_STEP]);
        expect([uiViewZoomAfter(1, MANY_NOTCHES), uiViewZoomAfter(1, -MANY_NOTCHES)]).toEqual([MAX_UI_VIEW_ZOOM, MIN_UI_VIEW_ZOOM]);
    });

    test("zooming past the actual size stops at it once", () => {
        expect([uiViewZoomAfter(0.9, 1), uiViewZoomAfter(1.1, -1), uiViewZoomAfter(1, 0)]).toEqual([1, 1, 1]);
    });

    test("is shown as a whole percentage", () => {
        expect([uiViewZoomText(1), uiViewZoomText(1 / UI_VIEW_ZOOM_STEP), uiViewZoomText(0.734)]).toEqual(["100%", "80%", "73%"]);
    });
});
