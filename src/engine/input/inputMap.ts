import {Resource} from "../core/resource";
import {GamepadAxis, GamepadAxisDirection} from "./gamepadAxis";
import type {GamepadButton} from "./gamepadButton";
import {Key} from "./key";
import type {PointerButton} from "./pointerButton";

export const INPUT_MAP_RESOURCE_NAME = "InputMap";

export const DEFAULT_GAMEPAD_AXIS_THRESHOLD = 0.5;

export class KeyChord {
    public key: Key = Key.A;
    public ctrl = false;
    public alt = false;
    public shift = false;
    public meta = false;
}

export class GamepadAxisBinding {
    public axis: GamepadAxis = GamepadAxis.LeftX;
    public direction: GamepadAxisDirection = GamepadAxisDirection.Positive;
    public threshold = DEFAULT_GAMEPAD_AXIS_THRESHOLD;
}

export class InputMapAction {
    public name = "";
    public keys: Key[] = [];
    public chords: KeyChord[] = [];
    public buttons: PointerButton[] = [];
    public gamepadButtons: GamepadButton[] = [];
    public gamepadAxes: GamepadAxisBinding[] = [];
    public taps = false;
}

export class InputMap extends Resource {
    public actions: InputMapAction[] = [];
}
