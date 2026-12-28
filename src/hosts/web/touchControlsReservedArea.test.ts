import {describe, expect, test} from "../../engine/testing/harness";
import {GamepadButton} from "../../engine/input/gamepadButton";
import type {TouchControlsLayout} from "../../engine/input/touchControlsCommandDecoding";
import {TouchStickStyle} from "../../engine/input/touchControlsStickStyle";
import {TouchControlsPlacement} from "../../engine/input/touchControlsPlacement";
import {NO_SAFE_AREA_INSETS} from "./safeAreaInsets";
import type {SafeAreaInsets} from "./safeAreaInsets";
import {touchLayout} from "./testing/touchLayouts";
import {NO_RESERVED_AREA, reservedTouchAreaOf} from "./touchControlsReservedArea";
import type {ReservedTouchArea} from "./touchControlsReservedArea";
import {LEVER_LENGTH_FRACTION_OF_STICK, MAIN_BUTTON_FRACTION_OF_STICK, touchControlSizesOf} from "./touchControlsSizes";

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
const LEVER_PX = STICK_PX * LEVER_LENGTH_FRACTION_OF_STICK;
const MAIN_BUTTON_PX = STICK_PX * MAIN_BUTTON_FRACTION_OF_STICK;
const FIRE = {button: GamepadButton.South, label: "FIRE"};
const LEVERS = {leftStickStyle: TouchStickStyle.TrackLevers};
const PAUSE = {button: GamepadButton.Start, label: "PAUSE"};

function buttons(count: number): Partial<TouchControlsLayout> {
    return {buttons: Array.from({length: count}, () => ({button: GamepadButton.East, label: "A"}))};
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
        ["OverlayInLandscape reserves nothing in landscape", {placement: TouchControlsPlacement.OverlayInLandscape}, LANDSCAPE, NO_RESERVED_AREA],
        ["OverlayInLandscape reserves a band in portrait", {placement: TouchControlsPlacement.OverlayInLandscape}, PORTRAIT, band(STICK)],
        ["landscape columns are as wide as the left stick when that is widest", buttons(1), LANDSCAPE, columns(STICK)],
        ["landscape columns hold buttons two to a row", {...NO_CONTROLS, ...buttons(3)}, LANDSCAPE, columns(TWO_BUTTONS)],
        ["landscape columns are as wide as the right stick when that is widest", {...NO_CONTROLS, rightStick: true, ...buttons(4)}, LANDSCAPE, columns(STICK)],
        ["a square container counts as landscape", {}, SQUARE, columns(STICK)],
        ["a portrait band is as tall as the left stick when that is tallest", buttons(2), PORTRAIT, band(STICK)],
        ["a portrait band holds buttons above a right stick", {rightStick: true, ...buttons(2)}, PORTRAIT, band(STICK + GAP_PX + BUTTON_PX)],
        ["a portrait band holds buttons four to a row", {...NO_CONTROLS, ...buttons(5)}, PORTRAIT, band(TWO_BUTTONS)],
        ["a pause button has its own place, so two others still share one row", {...NO_CONTROLS, buttons: [...buttons(2).buttons!, PAUSE]}, PORTRAIT, band(BUTTON_PX + 2 * GAP_PX)],
        ["a pause button alone still has a column to stand in", {...NO_CONTROLS, buttons: [PAUSE]}, LANDSCAPE, columns(BUTTON_PX + 2 * GAP_PX)],
        ["a portrait band holds the bigger South button", {...NO_CONTROLS, buttons: [FIRE]}, PORTRAIT, band(MAIN_BUTTON_PX + 2 * GAP_PX)],
        ["levers take a column on each side", LEVERS, LANDSCAPE, columns(STICK)],
        ["a portrait band holds South above the right lever", {...LEVERS, buttons: [FIRE]}, PORTRAIT, band(LEVER_PX + GAP_PX + MAIN_BUTTON_PX + 2 * GAP_PX)],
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

describe("reservedTouchAreaOf with safe-area insets", () => {
    const ALL_SIDES: SafeAreaInsets = {leftPx: 59, topPx: 7, rightPx: 47, bottomPx: 21};
    const LEFT_ONLY: SafeAreaInsets = {...NO_SAFE_AREA_INSETS, leftPx: 30};
    const UPRIGHT: SafeAreaInsets = {...NO_SAFE_AREA_INSETS, topPx: 59, bottomPx: 34};
    const CASES: [proves: string, layout: Partial<TouchControlsLayout>, container: readonly [number, number], insets: SafeAreaInsets, area: ReservedTouchArea][] = [
        ["each column grows by the inset on its own side", {}, LANDSCAPE, ALL_SIDES, {leftPx: STICK + 59, rightPx: STICK + 47, bottomPx: 0}],
        ["an inset on one side leaves the other column as it was", {}, LANDSCAPE, LEFT_ONLY, {leftPx: STICK + 30, rightPx: STICK, bottomPx: 0}],
        ["a portrait band grows by the bottom inset only", {}, PORTRAIT, ALL_SIDES, band(STICK + 21)],
        ["the top inset of an upright phone reserves nothing", {}, PORTRAIT, UPRIGHT, band(STICK + 34)],
        ["a chosen size is the controls' part of a column", {reservedCssPx: 90}, LANDSCAPE, ALL_SIDES, {leftPx: 90 + 59, rightPx: 90 + 47, bottomPx: 0}],
        ["a chosen size is the controls' part of a band", {reservedCssPx: 90}, PORTRAIT, UPRIGHT, band(90 + 34)],
        ["the cap on columns leaves the insets out", {reservedCssPx: 1000}, LANDSCAPE, ALL_SIDES, {leftPx: LONG_PX / 4 + 59, rightPx: LONG_PX / 4 + 47, bottomPx: 0}],
        ["the cap on a band leaves the inset out", {reservedCssPx: 1000}, PORTRAIT, UPRIGHT, band(LONG_PX / 2 + 34)],
        ["no controls reserve no columns for an inset", NO_CONTROLS, LANDSCAPE, ALL_SIDES, NO_RESERVED_AREA],
        ["no controls reserve no band for an inset", NO_CONTROLS, PORTRAIT, UPRIGHT, NO_RESERVED_AREA],
        ["Overlay reserves nothing for an inset", {placement: TouchControlsPlacement.Overlay}, LANDSCAPE, ALL_SIDES, NO_RESERVED_AREA],
    ];
    for (const [proves, layout, [widthPx, heightPx], insets, area] of CASES) {
        test(proves, () => expect(reservedTouchAreaOf(touchLayout({placement: TouchControlsPlacement.Beside, ...layout}), widthPx, heightPx, SIZES, insets)).toEqual(area));
    }
});
