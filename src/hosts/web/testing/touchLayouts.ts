import type {TouchControlsGyroLayout, TouchControlsLayout} from "../../../engine/input/touchControlsCommandDecoding";
import {DEFAULT_GYRO_DEADZONE_DEGREES, DEFAULT_GYRO_FULL_TILT_DEGREES, TouchGyroDirection, TouchGyroStick} from "../../../engine/input/touchControlsGyro";
import {TouchControlsOrientation} from "../../../engine/input/touchControlsOrientation";
import {FIT_RESERVED_TO_CONTROLS, TouchControlsPlacement} from "../../../engine/input/touchControlsPlacement";
import {TouchStickStyle} from "../../../engine/input/touchControlsStickStyle";
import {TouchControlsVisibility} from "../../../engine/input/touchControlsVisibility";
import {HALF} from "../../../engine/math/units";

export function gyroLayout(overrides: Partial<TouchControlsGyroLayout> = {}): TouchControlsGyroLayout {
    return {
        stick: TouchGyroStick.None,
        fullTiltDegrees: DEFAULT_GYRO_FULL_TILT_DEGREES,
        deadzoneDegrees: DEFAULT_GYRO_DEADZONE_DEGREES,
        xDirection: TouchGyroDirection.Normal,
        yDirection: TouchGyroDirection.Normal,
        ...overrides,
    };
}

export function touchLayout(overrides: Partial<TouchControlsLayout> = {}): TouchControlsLayout {
    return {
        visibility: TouchControlsVisibility.Auto,
        leftStick: true,
        leftStickStyle: TouchStickStyle.Stick,
        rightStick: false,
        leftStickLabel: "",
        rightStickLabel: "",
        opacity: HALF,
        gyro: gyroLayout(),
        placement: TouchControlsPlacement.Overlay,
        reservedCssPx: FIT_RESERVED_TO_CONTROLS,
        orientation: TouchControlsOrientation.Any,
        buttons: [],
        ...overrides,
    };
}
