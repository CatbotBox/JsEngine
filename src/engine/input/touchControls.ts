import {Resource} from "../core/resource";
import {GamepadButton} from "./gamepadButton";
import {DEFAULT_GYRO_DEADZONE_DEGREES, DEFAULT_GYRO_FULL_TILT_DEGREES, TouchGyroDirection, TouchGyroStick} from "./touchControlsGyro";
import {TouchControlsVisibility} from "./touchControlsVisibility";

export const DEFAULT_TOUCH_CONTROLS_OPACITY = 0.5;

export class TouchControlsButton {
    public button: GamepadButton = GamepadButton.South;
    public label = "";
}

export class TouchControls extends Resource {
    public visibility = TouchControlsVisibility.Auto;
    public leftStick = true;
    public rightStick = false;
    public buttons: TouchControlsButton[] = [];
    public opacity = DEFAULT_TOUCH_CONTROLS_OPACITY;
    public gyroStick = TouchGyroStick.None;
    public gyroFullTiltDegrees = DEFAULT_GYRO_FULL_TILT_DEGREES;
    public gyroDeadzoneDegrees = DEFAULT_GYRO_DEADZONE_DEGREES;
    public gyroXDirection = TouchGyroDirection.Normal;
    public gyroYDirection = TouchGyroDirection.Normal;
}
