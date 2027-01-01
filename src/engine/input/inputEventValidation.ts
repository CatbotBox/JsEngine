import {isTiltAxis} from "./gamepadAxis";
import {TOUCH_CONTROLS_PAD} from "./touchControlsCommands";
import {isGameOrientation} from "../project/gameOrientation";
import {Key} from "./key";
import {POINTER_BUTTONS} from "./pointerButton";
import {CHROMIUM_GAMEPAD_AXIS_LIMIT, CHROMIUM_GAMEPAD_BUTTON_LIMIT, GAMEPAD_SLOT_LIMIT, POINTER_KINDS} from "./inputEvent";
import type {ClipboardCommand, InputEvent, InputEventType} from "./inputEvent";

type EventFields = Readonly<Record<string, unknown>>;

const KEYS: ReadonlySet<unknown> = new Set<unknown>(Object.values(Key));
const BUTTONS: ReadonlySet<unknown> = new Set<unknown>(POINTER_BUTTONS);
const KINDS: ReadonlySet<unknown> = new Set<unknown>(POINTER_KINDS);
const CLIPBOARD_COMMANDS: ReadonlySet<unknown> = new Set<ClipboardCommand>(["cut"]);
const BUTTON_VALUE_MIN = 0;
const BUTTON_VALUE_MAX = 1;
const AXIS_VALUE_MIN = -1;
const AXIS_VALUE_MAX = 1;

const isBoolean = (value: unknown): boolean => typeof value === "boolean";
const isFiniteNumber = (value: unknown): boolean => typeof value === "number" && Number.isFinite(value);
const hasModifiers = (event: EventFields): boolean =>
    isBoolean(event.ctrl) && isBoolean(event.alt) && isBoolean(event.shift) && isBoolean(event.meta);
const hasPosition = (event: EventFields): boolean => isFiniteNumber(event.x) && isFiniteNumber(event.y);
const hasPointerKindOrNone = (event: EventFields): boolean => event.pointerKind === undefined || KINDS.has(event.pointerKind);
const isPointerEvent = (event: EventFields): boolean => hasPosition(event) && hasModifiers(event) && hasPointerKindOrNone(event);
const isButtonEvent = (event: EventFields): boolean => BUTTONS.has(event.button) && isPointerEvent(event);
const isIndexBelow = (value: unknown, limit: number): boolean =>
    typeof value === "number" && Number.isInteger(value) && value >= 0 && value < limit;
const isNumberWithin = (value: unknown, min: number, max: number): boolean => isFiniteNumber(value) && (value as number) >= min && (value as number) <= max;
const isPadIndex = (value: unknown): boolean => isIndexBelow(value, GAMEPAD_SLOT_LIMIT);

function codePointCount(text: string): number {
    let count = 0;
    for (const _codePoint of text) count++;
    return count;
}

function isCompositionCaret(caret: unknown, text: string): boolean {
    return typeof caret === "number" && Number.isInteger(caret) && caret >= 0 && caret <= codePointCount(text);
}

function isAxisOfPad(pad: unknown, axis: unknown): boolean {
    return isIndexBelow(axis, CHROMIUM_GAMEPAD_AXIS_LIMIT) || (pad === TOUCH_CONTROLS_PAD && typeof axis === "number" && isTiltAxis(axis));
}

const HAS_FIELDS_OF_TYPE: Readonly<Record<InputEventType, (event: EventFields) => boolean>> = {
    keyDown: event => KEYS.has(event.key) && isBoolean(event.repeat) && hasModifiers(event),
    keyUp: event => KEYS.has(event.key) && hasModifiers(event),
    text: event => typeof event.text === "string",
    pointerDown: isButtonEvent,
    pointerUp: isButtonEvent,
    pointerMove: isPointerEvent,
    wheel: event => isFiniteNumber(event.delta) && hasPosition(event) && hasModifiers(event),
    focus: event => isBoolean(event.focused),
    windowState: event => isBoolean(event.fullscreen) && isBoolean(event.fullscreenSwitchable) && isBoolean(event.fullscreenNeedsPlayerAction),
    screenState: event => isBoolean(event.keepScreenOn) && isBoolean(event.keepScreenOnSupported) && isGameOrientation(event.orientation),
    paste: event => typeof event.text === "string",
    clipboard: event => CLIPBOARD_COMMANDS.has(event.command),
    composition: event => typeof event.text === "string" && isCompositionCaret(event.caret, event.text),
    gamepadConnected: event => isPadIndex(event.pad) && typeof event.id === "string" && isBoolean(event.standardMapping),
    gamepadDisconnected: event => isPadIndex(event.pad),
    gamepadButton: event =>
        isPadIndex(event.pad) && isIndexBelow(event.button, CHROMIUM_GAMEPAD_BUTTON_LIMIT) && isBoolean(event.pressed)
        && isNumberWithin(event.value, BUTTON_VALUE_MIN, BUTTON_VALUE_MAX),
    gamepadAxis: event =>
        isPadIndex(event.pad) && isAxisOfPad(event.pad, event.axis) && isNumberWithin(event.value, AXIS_VALUE_MIN, AXIS_VALUE_MAX),
};

export function isInputEvent(value: unknown): value is InputEvent {
    if (typeof value !== "object" || value === null) return false;
    const event = value as EventFields;
    const type = event.type;
    if (typeof type !== "string" || !Object.prototype.hasOwnProperty.call(HAS_FIELDS_OF_TYPE, type)) return false;
    return HAS_FIELDS_OF_TYPE[type as InputEventType](event);
}
