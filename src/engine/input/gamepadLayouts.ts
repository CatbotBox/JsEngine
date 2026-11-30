import {Resource} from "../core/resource";
import {GamepadAxis} from "./gamepadAxis";
import {GamepadButton} from "./gamepadButton";

export class GamepadLayoutButton {
    public button: GamepadButton = GamepadButton.South;
    public raw = 0;
}

export class GamepadLayoutAxis {
    public axis: GamepadAxis = GamepadAxis.LeftX;
    public raw = 0;
    public inverted = false;
}

export class GamepadLayout {
    public idContains = "";
    public buttons: GamepadLayoutButton[] = [];
    public axes: GamepadLayoutAxis[] = [];
}

export class GamepadLayouts extends Resource {
    public layouts: GamepadLayout[] = [];
}
