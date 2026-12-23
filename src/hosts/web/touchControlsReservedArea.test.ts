import {describe, expect, test} from "../../engine/testing/harness";
import {GamepadButton} from "../../engine/input/gamepadButton";
import type {TouchControlsLayout} from "../../engine/input/touchControlsCommandDecoding";
import {TouchControlsPlacement} from "../../engine/input/touchControlsPlacement";
import {touchLayout} from "./testing/touchLayouts";
import {NO_RESERVED_AREA, reservedTouchAreaOf} from "./touchControlsReservedArea";
import type {ReservedTouchArea} from "./touchControlsReservedArea";
import {touchControlSizesOf} from "./touchControlsSizes";

const LONG_PX = 800;
const SHORT_PX = 400;
const LANDSCAPE = [LONG_PX, SHORT_PX] as const;
const PORTRAIT = [SHORT_PX, LONG_PX] as const;
const SQUARE = [LONG_PX, LONG_PX] as const;
const STICK_PX = 120;
const BUTTON_PX = 52;
const GAP_PX = 10;
const SIZES = {stickPx: STICK_PX, buttonPx: BUTTON_PX, gapPx: GAP_PX};
const STICK = STICK_PX + 2 * GAP_PX;
const TWO_BUTTONS = 2 * BUTTON_PX + 3 * GAP_PX;
const NO_CONTROLS = {leftStick: false};

function buttons(count: number): Partial<TouchControlsLayout> {
    return {buttons: Array.from({length: count}, () => ({button: GamepadButton.South, label: "A"}))};
}

function columns(widthPx: number): ReservedTouchArea {
    return {leftPx: widthPx, rightPx: widthPx, bottomPx: 0};
}

function band(heightPx: number): ReservedTouchArea {
    return {leftPx: 0, rightPx: 0, bottomPx: heightPx};
}

test("controls scale with the viewport's shorter side between their smallest and largest px", () => {
    expect(touchControlSizesOf(LONG_PX, SHORT_PX)).toEqual(SIZES);
    expect(touchControlSizesOf(200, SHORT_PX)).toEqual({stickPx: 96, buttonPx: 44, gapPx: 8});
    expect(touchControlSizesOf(2000, 2000)).toEqual({stickPx: 160, buttonPx: 64, gapPx: 16});
});

describe("reservedTouchAreaOf", () => {
    const CASES: [proves: string, layout: Partial<TouchControlsLayout>, container: readonly [number, number], area: ReservedTouchArea][] = [
        ["Overlay reserves nothing", {placement: TouchControlsPlacement.Overlay}, LANDSCAPE, NO_RESERVED_AREA],
        ["landscape columns are as wide as the left stick when that is widest", buttons(1), LANDSCAPE, columns(STICK)],
        ["landscape columns hold buttons two to a row", {...NO_CONTROLS, ...buttons(3)}, LANDSCAPE, columns(TWO_BUTTONS)],
        ["landscape columns are as wide as the right stick when that is widest", {...NO_CONTROLS, rightStick: true, ...buttons(4)}, LANDSCAPE, columns(STICK)],
        ["a square container counts as landscape", {}, SQUARE, columns(STICK)],
        ["a portrait band is as tall as the left stick when that is tallest", buttons(2), PORTRAIT, band(STICK)],
        ["a portrait band holds buttons above a right stick", {rightStick: true, ...buttons(2)}, PORTRAIT, band(STICK + GAP_PX + BUTTON_PX)],
        ["a portrait band holds buttons four to a row", {...NO_CONTROLS, ...buttons(5)}, PORTRAIT, band(TWO_BUTTONS)],
        ["no controls reserve no columns", NO_CONTROLS, LANDSCAPE, NO_RESERVED_AREA],
        ["no controls reserve no band", NO_CONTROLS, PORTRAIT, NO_RESERVED_AREA],
        ["a chosen size is the column width as is", {reservedCssPx: 90}, LANDSCAPE, columns(90)],
        ["a chosen size is the band height as is", {reservedCssPx: 90}, PORTRAIT, band(90)],
        ["columns take at most half the container", {reservedCssPx: 1000}, LANDSCAPE, columns(LONG_PX / 4)],
        ["a band takes at most half the container", {reservedCssPx: 1000}, PORTRAIT, band(LONG_PX / 2)],
    ];
    for (const [proves, layout, [widthPx, heightPx], area] of CASES) {
        test(proves, () => expect(reservedTouchAreaOf(touchLayout({placement: TouchControlsPlacement.Beside, ...layout}), widthPx, heightPx, SIZES)).toEqual(area));
    }
});
