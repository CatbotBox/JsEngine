import {Resource} from "../core/resource";
import {GamepadButton} from "./gamepadButton";
import {DEFAULT_GYRO_DEADZONE_DEGREES, DEFAULT_GYRO_FULL_TILT_DEGREES, TouchGyroDirection, TouchGyroMode} from "./touchControlsGyro";
import {FIT_RESERVED_TO_CONTROLS, TouchControlsPlacement} from "./touchControlsPlacement";
import {TouchStickStyle} from "./touchControlsStickStyle";
import {TouchControlsVisibility} from "./touchControlsVisibility";

export const DEFAULT_TOUCH_CONTROLS_OPACITY = 0.5;

export class TouchControlsButton {
    public button: GamepadButton = GamepadButton.South;
    public label = "";
}

export class TouchControls extends Resource {
    public visibility = TouchControlsVisibility.Auto;
    public leftStick = true;
    public leftStickStyle = TouchStickStyle.Stick;
    public rightStick = false;
    public leftStickLabel = "";
    public rightStickLabel = "";
    public buttons: TouchControlsButton[] = [];
    public opacity = DEFAULT_TOUCH_CONTROLS_OPACITY;
    public gyroMode = TouchGyroMode.Off;
    public gyroFullTiltDegrees = DEFAULT_GYRO_FULL_TILT_DEGREES;
    public gyroDeadzoneDegrees = DEFAULT_GYRO_DEADZONE_DEGREES;
    public gyroXDirection = TouchGyroDirection.Normal;
    public gyroYDirection = TouchGyroDirection.Normal;
    public placement = TouchControlsPlacement.Overlay;
    public reservedCssPx = FIT_RESERVED_TO_CONTROLS;
    private _tiltRecalibrations = 0;
    private _concealed = false;

    public get concealed(): boolean {
        return this._concealed;
    }

    public conceal(): void {
        this._concealed = true;
    }

    public reveal(): void {
        this._concealed = false;
    }

    public get tiltRecalibrations(): number {
        return this._tiltRecalibrations;
    }

    public recalibrateTilt(): void {
        this._tiltRecalibrations++;
    }
}
