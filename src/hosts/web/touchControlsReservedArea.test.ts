import {describe, expect, test} from "../../engine/testing/harness";
import {GamepadButton} from "../../engine/input/gamepadButton";
import type {TouchControlsLayout, TouchControlsLayoutButton} from "../../engine/input/touchControlsCommandDecoding";
import {DEFAULT_GYRO_DEADZONE_DEGREES, DEFAULT_GYRO_FULL_TILT_DEGREES, TouchGyroDirection, TouchGyroStick} from "../../engine/input/touchControlsGyro";
import {FIT_RESERVED_TO_CONTROLS, TouchControlsPlacement} from "../../engine/input/touchControlsPlacement";
import {TouchControlsOrientation} from "../../engine/input/touchControlsOrientation";
import {TouchControlsVisibility} from "../../engine/input/touchControlsVisibility";
import {HALF} from "../../engine/math/units";
import {NO_RESERVED_AREA, reservedTouchAreaOf, reservesColumns, sameReservedArea} from "./touchControlsReservedArea";
import type {ReservedTouchArea} from "./touchControlsReservedArea";
import {touchControlSizesOf} from "./touchControlsSizes";

const NO_STICK_LABEL = "";
const LANDSCAPE_WIDTH_PX = 800;
const LANDSCAPE_HEIGHT_PX = 400;
const SIZES = touchControlSizesOf(LANDSCAPE_WIDTH_PX, LANDSCAPE_HEIGHT_PX);
const STICK_PX = 120;
const BUTTON_PX = 52;
const GAP_PX = 10;
const STICK_COLUMN_PX = STICK_PX + 2 * GAP_PX;
const TWO_BUTTONS_COLUMN_PX = 2 * BUTTON_PX + GAP_PX + 2 * GAP_PX;
const BUTTONS_OVER_RIGHT_STICK_BAND_PX = STICK_PX + GAP_PX + BUTTON_PX + 2 * GAP_PX;
const TWO_BUTTON_ROWS_BAND_PX = 2 * BUTTON_PX + GAP_PX + 2 * GAP_PX;
const CHOSEN_PX = 90;
const OVERSIZED_PX = 1000;
const SMALL_VIEWPORT_PX = 200;
const LARGE_VIEWPORT_PX = 2000;
const SMALLEST_STICK_PX = 96;
const SMALLEST_BUTTON_PX = 44;
const SMALLEST_GAP_PX = 8;
const LARGEST_STICK_PX = 160;
const LARGEST_BUTTON_PX = 64;
const LARGEST_GAP_PX = 16;
const NO_GYRO = {
    stick: TouchGyroStick.None,
    fullTiltDegrees: DEFAULT_GYRO_FULL_TILT_DEGREES,
    deadzoneDegrees: DEFAULT_GYRO_DEADZONE_DEGREES,
    xDirection: TouchGyroDirection.Normal,
    yDirection: TouchGyroDirection.Normal,
};

function buttons(count: number): TouchControlsLayoutButton[] {
    return Array.from({length: count}, () => ({button: GamepadButton.South, label: "A"}));
}

function besideLayout(overrides: Partial<TouchControlsLayout> = {}): TouchControlsLayout {
    return {
        visibility: TouchControlsVisibility.Auto,
        leftStick: true,
        rightStick: false,
        leftStickLabel: NO_STICK_LABEL,
        rightStickLabel: NO_STICK_LABEL,
        opacity: HALF,
        gyro: NO_GYRO,
        placement: TouchControlsPlacement.Beside,
        reservedCssPx: FIT_RESERVED_TO_CONTROLS,
        orientation: TouchControlsOrientation.Any,
        buttons: [],
        ...overrides,
    };
}

function columns(widthPx: number): ReservedTouchArea {
    return {leftPx: widthPx, rightPx: widthPx, bottomPx: 0};
}

function band(heightPx: number): ReservedTouchArea {
    return {leftPx: 0, rightPx: 0, bottomPx: heightPx};
}

function landscape(layout: TouchControlsLayout): ReservedTouchArea {
    return reservedTouchAreaOf(layout, LANDSCAPE_WIDTH_PX, LANDSCAPE_HEIGHT_PX, SIZES);
}

function portrait(layout: TouchControlsLayout): ReservedTouchArea {
    return reservedTouchAreaOf(layout, LANDSCAPE_HEIGHT_PX, LANDSCAPE_WIDTH_PX, SIZES);
}

describe("touchControlSizesOf", () => {
    test("controls scale with the viewport's shorter side between their smallest and largest px", () => {
        expect(SIZES).toEqual({stickPx: STICK_PX, buttonPx: BUTTON_PX, gapPx: GAP_PX});
        expect(touchControlSizesOf(SMALL_VIEWPORT_PX, LANDSCAPE_HEIGHT_PX)).toEqual({stickPx: SMALLEST_STICK_PX, buttonPx: SMALLEST_BUTTON_PX, gapPx: SMALLEST_GAP_PX});
        expect(touchControlSizesOf(LARGE_VIEWPORT_PX, LARGE_VIEWPORT_PX)).toEqual({stickPx: LARGEST_STICK_PX, buttonPx: LARGEST_BUTTON_PX, gapPx: LARGEST_GAP_PX});
    });
});

describe("reservedTouchAreaOf", () => {
    test("Overlay reserves nothing", () => {
        expect(landscape(besideLayout({placement: TouchControlsPlacement.Overlay, buttons: buttons(2)}))).toEqual(NO_RESERVED_AREA);
    });

    test("landscape: equal columns as wide as the widest side's controls plus a gap each side, buttons two to a row", () => {
        expect(landscape(besideLayout())).toEqual(columns(STICK_COLUMN_PX));
        expect(landscape(besideLayout({buttons: buttons(2)}))).toEqual(columns(STICK_COLUMN_PX));
        expect(landscape(besideLayout({leftStick: false, buttons: buttons(3)}))).toEqual(columns(TWO_BUTTONS_COLUMN_PX));
        expect(landscape(besideLayout({leftStick: false, rightStick: true, buttons: buttons(4)}))).toEqual(columns(STICK_COLUMN_PX));
    });

    test("portrait: a band below as tall as the taller side's controls, buttons above a right stick, four to a row", () => {
        expect(portrait(besideLayout({buttons: buttons(2)}))).toEqual(band(STICK_COLUMN_PX));
        expect(portrait(besideLayout({rightStick: true, buttons: buttons(2)}))).toEqual(band(BUTTONS_OVER_RIGHT_STICK_BAND_PX));
        expect(portrait(besideLayout({leftStick: false, buttons: buttons(5)}))).toEqual(band(TWO_BUTTON_ROWS_BAND_PX));
    });

    test("a square container counts as landscape", () => {
        expect(reservedTouchAreaOf(besideLayout(), LANDSCAPE_WIDTH_PX, LANDSCAPE_WIDTH_PX, SIZES)).toEqual(columns(STICK_COLUMN_PX));
    });

    test("no controls reserve nothing", () => {
        expect(landscape(besideLayout({leftStick: false}))).toEqual(NO_RESERVED_AREA);
        expect(portrait(besideLayout({leftStick: false}))).toEqual(NO_RESERVED_AREA);
    });

    test("a chosen size is the column width or band height as is", () => {
        expect(landscape(besideLayout({reservedCssPx: CHOSEN_PX}))).toEqual(columns(CHOSEN_PX));
        expect(portrait(besideLayout({reservedCssPx: CHOSEN_PX}))).toEqual(band(CHOSEN_PX));
    });

    test("the controls never take more than half the container", () => {
        expect(landscape(besideLayout({reservedCssPx: OVERSIZED_PX}))).toEqual(columns(LANDSCAPE_WIDTH_PX * HALF * HALF));
        expect(portrait(besideLayout({reservedCssPx: OVERSIZED_PX}))).toEqual(band(LANDSCAPE_WIDTH_PX * HALF));
    });
});

describe("reserved area helpers", () => {
    test("columns are told apart from a band, and areas compare by value", () => {
        expect([reservesColumns(columns(CHOSEN_PX)), reservesColumns(band(CHOSEN_PX)), reservesColumns(NO_RESERVED_AREA)]).toEqual([true, false, false]);
        expect([sameReservedArea(columns(CHOSEN_PX), columns(CHOSEN_PX)), sameReservedArea(columns(CHOSEN_PX), band(CHOSEN_PX))]).toEqual([true, false]);
    });
});
