import {describe, expect, test} from "../../engine/testing/harness";
import {DEFAULT_COLOR_MARKER_LIGHT} from "../../engine/ui";
import type {UiContentBox} from "../../engine/ui/node/uiContentBox";
import {OPEN_COLOR_PICKER_SYSTEMS, openPickerAt} from "../../engine/testing/uiColorPickerScene";
import {Color} from "../../engine/rendering/color";
import {offsetBy} from "../../engine/testing/uiWidgetScenes";
import {rgbAt, rgbsIn} from "./testing/pixelFrames";
import {PixelScene} from "./testing/pixelScene";

const UNIT_WIDTH_PX = 8, UNIT_HEIGHT_PX = 16;
const HALF_BLOCK_SAMPLES_PER_UNIT = 2;
const RED = Color.hex("#ff0000"), WHITE = Color.hex("#ffffff"), BLACK = Color.hex("#000000");

function renderOpenPicker() {
    const scene = new PixelScene({size: {widthPx: 400, heightPx: 400}, systems: OPEN_COLOR_PICKER_SYSTEMS});
    const {square, strip} = openPickerAt(scene.world, offsetBy(1, 1), RED);
    const frame = scene.settle();
    const pixelBox = ({left, top, width, height}: UiContentBox) =>
        ({left: left * UNIT_WIDTH_PX, top: top * UNIT_HEIGHT_PX, right: (left + width) * UNIT_WIDTH_PX, bottom: (top + height) * UNIT_HEIGHT_PX});
    return {frame, square: pixelBox(square()), strip: pixelBox(strip())};
}

describe("UiPixelPassSystem colour field and picker", () => {
    test("the square shades per framebuffer pixel, white at the top left, red at the top right and black along the bottom, with a ring around the chosen colour", () => {
        const {frame, square: {left, top, right, bottom}} = renderOpenPicker();
        expect([rgbAt(frame, left, top), rgbAt(frame, right - 1, top), rgbAt(frame, left, bottom - 1), rgbAt(frame, right - 1, bottom - 1)]).toEqual([WHITE, RED, BLACK, BLACK]);
        const middle = Math.floor((top + bottom) / 2);
        expect(rgbsIn(frame, left, middle, right, middle + 1).size).toBeGreaterThan((right - left) / UNIT_WIDTH_PX * HALF_BLOCK_SAMPLES_PER_UNIT);
        expect(rgbsIn(frame, right - UNIT_WIDTH_PX, top, right, top + UNIT_HEIGHT_PX).has(DEFAULT_COLOR_MARKER_LIGHT)).toBe(true);
    });

    test("the hue strip shades per framebuffer row from red back to red, and the field's swatch is the exact colour", () => {
        const {frame, strip: {left, top, bottom}} = renderOpenPicker();
        expect(rgbsIn(frame, left, top, left + 1, bottom).size).toBeGreaterThan((bottom - top) / UNIT_HEIGHT_PX * HALF_BLOCK_SAMPLES_PER_UNIT);
        expect(rgbAt(frame, left, bottom - 1)).toBe(RED);
        expect([rgbsIn(frame, 8, 16, 24, 32), rgbAt(frame, 24, 16)]).toEqual([new Set([RED]), BLACK]);
    });
});
