import {Resource} from "../core/resource";
import {GamepadButton} from "./gamepadButton";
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
}
