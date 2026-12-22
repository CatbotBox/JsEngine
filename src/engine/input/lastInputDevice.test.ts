import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core/world";
import {GamepadAxis} from "./gamepadAxis";
import {GamepadButton} from "./gamepadButton";
import {GamepadSettings} from "./gamepadSettings";
import {Input} from "./input";
import {NO_MODIFIERS, PointerKind} from "./inputEvent";
import type {InputEvent} from "./inputEvent";
import {Key} from "./key";
import {InputDevice, lastInputDeviceOf} from "./lastInputDevice";
import {LastInputDeviceSystem} from "./lastInputDeviceSystem";
import {PointerButton} from "./pointerButton";
import {TOUCH_CONTROLS_PAD} from "./touchControlsCommands";

const PAD = 0;
const PAD_ID = "test pad";
const STANDARD_MAPPING = true;
const PRESSED = true;
const RELEASED = false;
const FULL_PRESS = 1;
const NO_PRESS = 0;
const NOT_REPEATED = false;
const STICK_DRIFT = 0.15;
const STICK_TILT = 0.6;
const TRIGGER_DRIFT = 0.05;
const POINTER_START = 10;
const POINTER_NUDGE = 10.4;
const POINTER_FAR = 13;

function deviceWorld(): World {
    const world = new World({platform: new MemoryPlatform()});
    world.getOrCreateSystem(LastInputDeviceSystem);
    world.step();
    return world;
}

function deviceAfter(world: World, ...events: InputEvent[]): InputDevice {
    const input = world.resources.get(Input);
    for (const event of events) input.enqueue(event);
    world.step();
    return lastInputDeviceOf(world);
}

function keyPress(key: Key): InputEvent[] {
    return [{type: "keyDown", key, repeat: NOT_REPEATED, ...NO_MODIFIERS}, {type: "keyUp", key, ...NO_MODIFIERS}];
}

function padPress(button: GamepadButton, pad: number = PAD): InputEvent[] {
    return [{type: "gamepadButton", pad, button, pressed: PRESSED, value: FULL_PRESS}, {type: "gamepadButton", pad, button, pressed: RELEASED, value: NO_PRESS}];
}

function stick(value: number, pad: number = PAD): InputEvent {
    return {type: "gamepadAxis", pad, axis: GamepadAxis.LeftX, value};
}

function pointerMove(x: number, y: number): InputEvent {
    return {type: "pointerMove", x, y, ...NO_MODIFIERS};
}

function tap(x: number, y: number): InputEvent[] {
    return [
        {type: "pointerDown", button: PointerButton.Left, x, y, pointerKind: PointerKind.Touch, ...NO_MODIFIERS},
        {type: "pointerUp", button: PointerButton.Left, x, y, pointerKind: PointerKind.Touch, ...NO_MODIFIERS},
    ];
}

describe("the last input device", () => {
    test("is the keyboard in a world without the system", () => {
        expect(lastInputDeviceOf(new World({platform: new MemoryPlatform()}))).toBe(InputDevice.Keyboard);
    });

    test("starts on the keyboard, and a key press keeps it there", () => {
        const world = deviceWorld();
        expect(lastInputDeviceOf(world)).toBe(InputDevice.Keyboard);
        expect(deviceAfter(world, ...keyPress(Key.Z))).toBe(InputDevice.Keyboard);
    });

    test("a pad button press switches to the gamepad, and a key press switches back", () => {
        const world = deviceWorld();
        expect(deviceAfter(world, ...padPress(GamepadButton.North))).toBe(InputDevice.Gamepad);
        expect(deviceAfter(world, ...keyPress(Key.Z))).toBe(InputDevice.Keyboard);
    });

    test("a pad that is only connected stays on the keyboard", () => {
        const world = deviceWorld();
        expect(deviceAfter(world, {type: "gamepadConnected", pad: PAD, id: PAD_ID, standardMapping: STANDARD_MAPPING})).toBe(InputDevice.Keyboard);
    });

    test("stick and trigger drift under their deadzones stays on the keyboard; a tilted stick switches", () => {
        const world = deviceWorld();
        const settings = new GamepadSettings();
        expect(STICK_DRIFT < settings.stickDeadzone && TRIGGER_DRIFT < settings.triggerDeadzone).toBe(true);
        expect(deviceAfter(world, stick(STICK_DRIFT), stick(-STICK_DRIFT))).toBe(InputDevice.Keyboard);
        expect(deviceAfter(world, {type: "gamepadButton", pad: PAD, button: GamepadButton.RightTrigger, pressed: RELEASED, value: TRIGGER_DRIFT})).toBe(InputDevice.Keyboard);
        expect(deviceAfter(world, stick(STICK_TILT))).toBe(InputDevice.Gamepad);
    });

    test("on the gamepad, a nudged mouse stays put while a moved or clicked mouse switches to the keyboard", () => {
        const world = deviceWorld();
        deviceAfter(world, pointerMove(POINTER_START, POINTER_START));
        expect(deviceAfter(world, ...padPress(GamepadButton.South))).toBe(InputDevice.Gamepad);
        expect(deviceAfter(world, pointerMove(POINTER_NUDGE, POINTER_START))).toBe(InputDevice.Gamepad);
        expect(deviceAfter(world, pointerMove(POINTER_FAR, POINTER_START))).toBe(InputDevice.Keyboard);
        expect(deviceAfter(world, ...padPress(GamepadButton.South))).toBe(InputDevice.Gamepad);
        expect(deviceAfter(world, {type: "pointerDown", button: PointerButton.Left, x: POINTER_FAR, y: POINTER_START, ...NO_MODIFIERS})).toBe(InputDevice.Keyboard);
    });

    test("a touch on the screen switches to touch, and a key press or a pad press switches away", () => {
        const world = deviceWorld();
        expect(deviceAfter(world, ...tap(POINTER_START, POINTER_START))).toBe(InputDevice.Touch);
        expect(deviceAfter(world, ...keyPress(Key.Z))).toBe(InputDevice.Keyboard);
        expect(deviceAfter(world, ...tap(POINTER_START, POINTER_START))).toBe(InputDevice.Touch);
        expect(deviceAfter(world, ...padPress(GamepadButton.South))).toBe(InputDevice.Gamepad);
    });

    test("a dragged finger switches to touch even from the gamepad", () => {
        const world = deviceWorld();
        expect(deviceAfter(world, ...padPress(GamepadButton.South))).toBe(InputDevice.Gamepad);
        expect(deviceAfter(world, {type: "pointerMove", x: POINTER_NUDGE, y: POINTER_START, pointerKind: PointerKind.Touch, ...NO_MODIFIERS})).toBe(InputDevice.Touch);
    });

    test("a pen counts as the mouse", () => {
        const world = deviceWorld();
        expect(deviceAfter(world, ...tap(POINTER_START, POINTER_START))).toBe(InputDevice.Touch);
        const penDown: InputEvent = {type: "pointerDown", button: PointerButton.Left, x: POINTER_START, y: POINTER_START, pointerKind: PointerKind.Pen, ...NO_MODIFIERS};
        expect(deviceAfter(world, penDown)).toBe(InputDevice.Keyboard);
    });

    test("on touch, a nudged mouse stays put while a moved mouse switches to the keyboard", () => {
        const world = deviceWorld();
        expect(deviceAfter(world, ...tap(POINTER_START, POINTER_START))).toBe(InputDevice.Touch);
        expect(deviceAfter(world, pointerMove(POINTER_NUDGE, POINTER_START))).toBe(InputDevice.Touch);
        expect(deviceAfter(world, pointerMove(POINTER_FAR, POINTER_START))).toBe(InputDevice.Keyboard);
    });

    test("the on-screen touch pad counts as touch, past the same deadzones as a real pad", () => {
        const world = deviceWorld();
        expect(deviceAfter(world, stick(STICK_DRIFT, TOUCH_CONTROLS_PAD))).toBe(InputDevice.Keyboard);
        expect(deviceAfter(world, ...padPress(GamepadButton.South, TOUCH_CONTROLS_PAD))).toBe(InputDevice.Touch);
        expect(deviceAfter(world, ...padPress(GamepadButton.South))).toBe(InputDevice.Gamepad);
        expect(deviceAfter(world, stick(STICK_TILT, TOUCH_CONTROLS_PAD))).toBe(InputDevice.Touch);
    });

    test("the touch pad connecting means the touch controls show, so the device is touch; a real pad connecting changes nothing", () => {
        const world = deviceWorld();
        expect(deviceAfter(world, {type: "gamepadConnected", pad: TOUCH_CONTROLS_PAD, id: "Touch controls", standardMapping: true})).toBe(InputDevice.Touch);
        expect(deviceAfter(world, {type: "gamepadConnected", pad: 0, id: "pad", standardMapping: true})).toBe(InputDevice.Touch);
    });
});
