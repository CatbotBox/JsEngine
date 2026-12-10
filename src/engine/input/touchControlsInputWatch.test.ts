import {describe, expect, test} from "../testing/harness";
import {GamepadAxis} from "./gamepadAxis";
import {GamepadButton} from "./gamepadButton";
import {GamepadSettings} from "./gamepadSettings";
import {NO_MODIFIERS, PointerKind} from "./inputEvent";
import type {InputEvent} from "./inputEvent";
import {Key} from "./key";
import {InputDevice} from "./lastInputDevice";
import {PointerButton} from "./pointerButton";
import {TOUCH_CONTROLS_PAD} from "./touchControlsCommands";
import {TouchControlsInputWatch} from "./touchControlsInputWatch";

const PAD = 0;
const PAD_ID = "test pad";
const TOUCH_PAD_ID = "Touch controls";
const STANDARD_MAPPING = true;
const PRESSED = true;
const RELEASED = false;
const FULL_PRESS = 1;
const NO_PRESS = 0;
const NOT_REPEATED = false;
const STICK_DRIFT = 0.15;
const STICK_TILT = 0.6;
const POINTER_START = 10;
const POINTER_NUDGE = 10.4;
const POINTER_FAR = 13;

const TOUCH_PAD_CONNECTED: InputEvent = {type: "gamepadConnected", pad: TOUCH_CONTROLS_PAD, id: TOUCH_PAD_ID, standardMapping: STANDARD_MAPPING};
const REAL_PAD_CONNECTED: InputEvent = {type: "gamepadConnected", pad: PAD, id: PAD_ID, standardMapping: STANDARD_MAPPING};

function keyPress(key: Key): InputEvent[] {
    return [{type: "keyDown", key, repeat: NOT_REPEATED, ...NO_MODIFIERS}, {type: "keyUp", key, ...NO_MODIFIERS}];
}

function padPress(button: GamepadButton, pad: number = PAD): InputEvent[] {
    return [{type: "gamepadButton", pad, button, pressed: PRESSED, value: FULL_PRESS}, {type: "gamepadButton", pad, button, pressed: RELEASED, value: NO_PRESS}];
}

function stick(value: number, pad: number = PAD): InputEvent {
    return {type: "gamepadAxis", pad, axis: GamepadAxis.LeftX, value};
}

function mouseMove(x: number, y: number): InputEvent {
    return {type: "pointerMove", x, y, pointerKind: PointerKind.Mouse, ...NO_MODIFIERS};
}

function pointerDown(x: number, y: number, pointerKind: PointerKind): InputEvent {
    return {type: "pointerDown", button: PointerButton.Left, x, y, pointerKind, ...NO_MODIFIERS};
}

function switchedAfter(watch: TouchControlsInputWatch, ...events: InputEvent[]): boolean {
    const settings = new GamepadSettings();
    for (const event of events) watch.watch(event, settings);
    return watch.takeSwitchedFromTouch();
}

function shownWatch(): TouchControlsInputWatch {
    const watch = new TouchControlsInputWatch();
    switchedAfter(watch, TOUCH_PAD_CONNECTED);
    return watch;
}

describe("TouchControlsInputWatch", () => {
    test("starts on the keyboard, so keys and pads switch nothing before the controls show", () => {
        const watch = new TouchControlsInputWatch();
        expect(watch.device).toBe(InputDevice.Keyboard);
        expect(switchedAfter(watch, ...keyPress(Key.Z), ...padPress(GamepadButton.South))).toBe(false);
    });

    test("the touch pad connecting means the controls show, so the device is touch", () => {
        expect(shownWatch().device).toBe(InputDevice.Touch);
    });

    test("a key press after the controls show switches from touch, once", () => {
        const watch = shownWatch();
        expect(switchedAfter(watch, ...keyPress(Key.Z))).toBe(true);
        expect(switchedAfter(watch, ...keyPress(Key.X))).toBe(false);
    });

    test("a real pad switches past its deadzones; drift and a bare connect do not", () => {
        const watch = shownWatch();
        expect(switchedAfter(watch, REAL_PAD_CONNECTED, stick(STICK_DRIFT))).toBe(false);
        expect(switchedAfter(watch, stick(STICK_TILT))).toBe(true);
        expect(watch.device).toBe(InputDevice.Gamepad);
        expect(switchedAfter(watch, TOUCH_PAD_CONNECTED, ...padPress(GamepadButton.South))).toBe(true);
    });

    test("the touch pad's own stick and buttons never switch from touch", () => {
        const watch = shownWatch();
        expect(switchedAfter(watch, stick(STICK_TILT, TOUCH_CONTROLS_PAD), ...padPress(GamepadButton.South, TOUCH_CONTROLS_PAD))).toBe(false);
        expect(watch.device).toBe(InputDevice.Touch);
    });

    test("a mouse switches only once moved past the threshold; its click alone does not", () => {
        const watch = shownWatch();
        expect(switchedAfter(watch, pointerDown(POINTER_START, POINTER_START, PointerKind.Touch))).toBe(false);
        expect(switchedAfter(watch, pointerDown(POINTER_START, POINTER_START, PointerKind.Mouse), pointerDown(POINTER_START, POINTER_START, PointerKind.Pen))).toBe(false);
        expect(switchedAfter(watch, mouseMove(POINTER_NUDGE, POINTER_START))).toBe(false);
        expect(switchedAfter(watch, mouseMove(POINTER_FAR, POINTER_START))).toBe(true);
    });

    test("a touch later in the same frame cancels the switch", () => {
        const watch = shownWatch();
        expect(switchedAfter(watch, ...keyPress(Key.Z), TOUCH_PAD_CONNECTED)).toBe(false);
        expect(switchedAfter(watch, ...keyPress(Key.Z), pointerDown(POINTER_START, POINTER_START, PointerKind.Touch))).toBe(false);
    });

    test("a touch on the view after a switch arms the watch again", () => {
        const watch = shownWatch();
        expect(switchedAfter(watch, ...keyPress(Key.Z))).toBe(true);
        expect(switchedAfter(watch, pointerDown(POINTER_START, POINTER_START, PointerKind.Touch))).toBe(false);
        expect(switchedAfter(watch, ...padPress(GamepadButton.East))).toBe(true);
    });
});
