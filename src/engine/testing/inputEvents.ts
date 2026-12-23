import type {GamepadAxis} from "../input/gamepadAxis";
import type {GamepadButton} from "../input/gamepadButton";
import {NO_MODIFIERS, PointerKind} from "../input/inputEvent";
import type {GamepadAxisEvent, GamepadButtonEvent, GamepadConnectedEvent, InputEvent, KeyDownEvent, KeyUpEvent, Modifiers, PointerDownEvent, PointerUpEvent} from "../input/inputEvent";
import type {Key} from "../input/key";
import {PointerButton} from "../input/pointerButton";

export const REPEATED = true;
export const NOT_REPEATED = false;
export const TEST_PAD_ID = "test pad";
export const FOCUS_GAINED: InputEvent = {type: "focus", focused: true};
export const FOCUS_LOST: InputEvent = {type: "focus", focused: false};
const FIRST_PAD = 0;

export function keyDown(key: Key, repeat: boolean = NOT_REPEATED, modifiers: Partial<Modifiers> = NO_MODIFIERS): KeyDownEvent {
    return {type: "keyDown", key, repeat, ...NO_MODIFIERS, ...modifiers};
}

export function keyUp(key: Key, modifiers: Partial<Modifiers> = NO_MODIFIERS): KeyUpEvent {
    return {type: "keyUp", key, ...NO_MODIFIERS, ...modifiers};
}

export function pointerDown(button: PointerButton, x: number, y: number): PointerDownEvent {
    return {type: "pointerDown", button, x, y, ...NO_MODIFIERS};
}

export function pointerUp(button: PointerButton, x: number, y: number): PointerUpEvent {
    return {type: "pointerUp", button, x, y, ...NO_MODIFIERS};
}

export function pointerMove(x: number, y: number): InputEvent {
    return {type: "pointerMove", x, y, ...NO_MODIFIERS};
}

export function touchDown(x: number, y: number): PointerDownEvent {
    return {...pointerDown(PointerButton.Left, x, y), pointerKind: PointerKind.Touch};
}

export function touchUp(x: number, y: number): PointerUpEvent {
    return {...pointerUp(PointerButton.Left, x, y), pointerKind: PointerKind.Touch};
}

export function padConnected(pad: number = FIRST_PAD, id: string = TEST_PAD_ID, standardMapping: boolean = true): GamepadConnectedEvent {
    return {type: "gamepadConnected", pad, id, standardMapping};
}

export function padDown(button: GamepadButton, pad: number = FIRST_PAD, value: number = 1): GamepadButtonEvent {
    return {type: "gamepadButton", pad, button, pressed: true, value};
}

export function padUp(button: GamepadButton, pad: number = FIRST_PAD, value: number = 0): GamepadButtonEvent {
    return {type: "gamepadButton", pad, button, pressed: false, value};
}

export function padAxis(axis: GamepadAxis, value: number, pad: number = FIRST_PAD): GamepadAxisEvent {
    return {type: "gamepadAxis", pad, axis, value};
}
