import type {GameOrientation} from "../project/gameOrientation";
import type {GamepadAxis} from "./gamepadAxis";
import type {GamepadButton} from "./gamepadButton";
import type {Key} from "./key";
import type {PointerButton} from "./pointerButton";

export interface Modifiers {
    readonly ctrl: boolean;
    readonly alt: boolean;
    readonly shift: boolean;
    readonly meta: boolean;
}

export const ANY_PAD = -1;
export const GAMEPAD_SLOT_LIMIT = 16;
export const CHROMIUM_GAMEPAD_BUTTON_LIMIT = 128;
export const CHROMIUM_GAMEPAD_AXIS_LIMIT = 16;

export const PointerKind = {
    Mouse: "mouse",
    Touch: "touch",
    Pen: "pen",
} as const;

export type PointerKind = typeof PointerKind[keyof typeof PointerKind];

export const POINTER_KINDS: readonly PointerKind[] = Object.values(PointerKind);

export const NO_MODIFIERS: Modifiers = Object.freeze({ctrl: false, alt: false, shift: false, meta: false});

export interface PointerPosition {
    readonly x: number;
    readonly y: number;
}

export interface PointerSource {
    readonly pointerKind?: PointerKind;
}

export interface KeyDownEvent extends Modifiers {
    readonly type: "keyDown";
    readonly key: Key;
    readonly repeat: boolean;
}

export interface KeyUpEvent extends Modifiers {
    readonly type: "keyUp";
    readonly key: Key;
}

export interface TextTypedEvent {
    readonly type: "text";
    readonly text: string;
}

export interface PointerDownEvent extends Modifiers, PointerPosition, PointerSource {
    readonly type: "pointerDown";
    readonly button: PointerButton;
}

export interface PointerUpEvent extends Modifiers, PointerPosition, PointerSource {
    readonly type: "pointerUp";
    readonly button: PointerButton;
}

export interface PointerMoveEvent extends Modifiers, PointerPosition, PointerSource {
    readonly type: "pointerMove";
}

export interface WheelScrollEvent extends Modifiers, PointerPosition {
    readonly type: "wheel";
    readonly delta: number;
}

export interface FocusChangeEvent {
    readonly type: "focus";
    readonly focused: boolean;
}

export interface ScreenStateEvent {
    readonly type: "screenState";
    readonly keepScreenOn: boolean;
    readonly keepScreenOnSupported: boolean;
    readonly orientation: GameOrientation;
}

export interface WindowStateEvent {
    readonly type: "windowState";
    readonly fullscreen: boolean;
    readonly fullscreenSwitchable: boolean;
    readonly fullscreenNeedsPlayerAction: boolean;
}

export interface TextPastedEvent {
    readonly type: "paste";
    readonly text: string;
}

export type ClipboardCommand = "cut";

export interface ClipboardCommandEvent {
    readonly type: "clipboard";
    readonly command: ClipboardCommand;
}

export interface TextCompositionEvent {
    readonly type: "composition";
    readonly text: string;
    readonly caret: number;
}

export interface GamepadConnectedEvent {
    readonly type: "gamepadConnected";
    readonly pad: number;
    readonly id: string;
    readonly standardMapping: boolean;
}

export interface GamepadDisconnectedEvent {
    readonly type: "gamepadDisconnected";
    readonly pad: number;
}

export interface GamepadButtonEvent {
    readonly type: "gamepadButton";
    readonly pad: number;
    readonly button: GamepadButton;
    readonly pressed: boolean;
    readonly value: number;
}

export interface GamepadAxisEvent {
    readonly type: "gamepadAxis";
    readonly pad: number;
    readonly axis: GamepadAxis;
    readonly value: number;
}

export type InputEvent =
    | KeyDownEvent
    | KeyUpEvent
    | TextTypedEvent
    | PointerDownEvent
    | PointerUpEvent
    | PointerMoveEvent
    | WheelScrollEvent
    | FocusChangeEvent
    | WindowStateEvent
    | ScreenStateEvent
    | TextPastedEvent
    | ClipboardCommandEvent
    | TextCompositionEvent
    | GamepadConnectedEvent
    | GamepadDisconnectedEvent
    | GamepadButtonEvent
    | GamepadAxisEvent;

export type InputEventType = InputEvent["type"];

export interface InputEventSink {
    enqueue(event: InputEvent): void;
}
