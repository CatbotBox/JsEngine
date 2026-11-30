import {Resource} from "../core/resource";
import type {World} from "../core/world";
import {GamepadAxis, GamepadAxisDirection} from "./gamepadAxis";
import type {GamepadButton} from "./gamepadButton";
import {Input} from "./input";
import type {InputAction} from "./input";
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
}

export class InputMap extends Resource {
    public actions: InputMapAction[] = [];
}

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
}

export type InputActionNames = Readonly<Record<string, string>>;

export type ResolvedInputActions<T extends InputActionNames> = {readonly [K in keyof T]: InputAction};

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
        return action;
    });
    return map;
}

function inputBoundToMap(world: World, names: readonly string[]): Input {
    const map = world.resources.tryGet(InputMap);
    if (map === undefined) {
        throw new Error(`This world has no ${INPUT_MAP_RESOURCE_NAME} resource to resolve the input actions ${names.map(name => JSON.stringify(name)).join(", ")} from: `
            + `list {"type": "${INPUT_MAP_RESOURCE_NAME}", "path": "assets/input.asset.json"} under "resources" in jsengine.project.json, or insert an ${INPUT_MAP_RESOURCE_NAME}`);
    }
    const input = world.resources.getOrCreate(Input);
    input.useInputMap(map);
    return input;
}

export function resolveInputAction(world: World, name: string): InputAction {
    return inputBoundToMap(world, [name]).action(name);
}

export function resolveInputActions<T extends InputActionNames>(world: World, names: T): ResolvedInputActions<T> {
    const input = inputBoundToMap(world, Object.values(names));
    const resolved: Partial<Record<keyof T, InputAction>> = {};
    for (const key of Object.keys(names) as (keyof T & string)[]) resolved[key] = input.action(names[key]);
    return resolved as ResolvedInputActions<T>;
}
