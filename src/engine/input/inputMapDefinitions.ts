import type {GamepadAxis, GamepadAxisDirection} from "./gamepadAxis";
import type {GamepadButton} from "./gamepadButton";
import type {Key} from "./key";
import type {PointerButton} from "./pointerButton";
import {GamepadAxisBinding, InputMap, InputMapAction, KeyChord} from "./inputMap";

export interface KeyChordDefinition {
    readonly key: Key;
    readonly ctrl?: boolean;
    readonly alt?: boolean;
    readonly shift?: boolean;
    readonly meta?: boolean;
}

export interface GamepadAxisBindingDefinition {
    readonly axis: GamepadAxis;
    readonly direction?: GamepadAxisDirection;
    readonly threshold?: number;
}

export interface InputActionDefinition {
    readonly keys?: readonly Key[];
    readonly chords?: readonly KeyChordDefinition[];
    readonly buttons?: readonly PointerButton[];
    readonly gamepadButtons?: readonly GamepadButton[];
    readonly gamepadAxes?: readonly GamepadAxisBindingDefinition[];
    readonly taps?: boolean;
}

const NO_KEYS: readonly Key[] = [];
const NO_CHORDS: readonly KeyChordDefinition[] = [];
const NO_BUTTONS: readonly PointerButton[] = [];
const NO_GAMEPAD_BUTTONS: readonly GamepadButton[] = [];
const NO_GAMEPAD_AXES: readonly GamepadAxisBindingDefinition[] = [];

function keyChordOf(definition: KeyChordDefinition): KeyChord {
    const chord = new KeyChord();
    chord.key = definition.key;
    chord.ctrl = definition.ctrl === true;
    chord.alt = definition.alt === true;
    chord.shift = definition.shift === true;
    chord.meta = definition.meta === true;
    return chord;
}

function gamepadAxisBindingOf(definition: GamepadAxisBindingDefinition): GamepadAxisBinding {
    const binding = new GamepadAxisBinding();
    binding.axis = definition.axis;
    if (definition.direction !== undefined) binding.direction = definition.direction;
    if (definition.threshold !== undefined) binding.threshold = definition.threshold;
    return binding;
}

export function inputMapOf(definitions: Readonly<Record<string, InputActionDefinition>>): InputMap {
    const map = new InputMap();
    map.actions = Object.keys(definitions).map(name => {
        const definition = definitions[name];
        const action = new InputMapAction();
        action.name = name;
        action.keys = [...(definition.keys ?? NO_KEYS)];
        action.chords = (definition.chords ?? NO_CHORDS).map(keyChordOf);
        action.buttons = [...(definition.buttons ?? NO_BUTTONS)];
        action.gamepadButtons = [...(definition.gamepadButtons ?? NO_GAMEPAD_BUTTONS)];
        action.gamepadAxes = (definition.gamepadAxes ?? NO_GAMEPAD_AXES).map(gamepadAxisBindingOf);
        action.taps = definition.taps === true;
        return action;
    });
    return map;
}
