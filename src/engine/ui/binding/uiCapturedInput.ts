import type {GamepadAxis, GamepadAxisDirection} from "../../input/gamepadAxis";
import type {GamepadButton} from "../../input/gamepadButton";
import type {Modifiers} from "../../input/inputEvent";
import type {Key} from "../../input/key";

export interface UiCapturedKey extends Modifiers {
    readonly kind: "key";
    readonly key: Key;
}

export interface UiCapturedGamepadButton {
    readonly kind: "gamepadButton";
    readonly button: GamepadButton;
}

export interface UiCapturedGamepadAxis {
    readonly kind: "gamepadAxis";
    readonly axis: GamepadAxis;
    readonly direction: GamepadAxisDirection;
}

export type UiCapturedInput = UiCapturedKey | UiCapturedGamepadButton | UiCapturedGamepadAxis;
