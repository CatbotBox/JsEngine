import {describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {World} from "@jsengine/engine/core";
import {GamepadAxis, GamepadButton, GamepadSettings, Input, Key, NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import type {InputEvent} from "@jsengine/engine/input";
import {lastInputDeviceOf, LastInputDeviceSystem, SwarmInputDevice} from "./inputDevice";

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

function deviceAfter(world: World, ...events: InputEvent[]): SwarmInputDevice {
    const input = world.resources.get(Input);
    for (const event of events) input.enqueue(event);
    world.step();
    return lastInputDeviceOf(world);
}

function keyPress(key: Key): InputEvent[] {
    return [{type: "keyDown", key, repeat: NOT_REPEATED, ...NO_MODIFIERS}, {type: "keyUp", key, ...NO_MODIFIERS}];
}

function padPress(button: GamepadButton): InputEvent[] {
    return [{type: "gamepadButton", pad: PAD, button, pressed: PRESSED, value: FULL_PRESS}, {type: "gamepadButton", pad: PAD, button, pressed: RELEASED, value: NO_PRESS}];
}

function stick(value: number): InputEvent {
    return {type: "gamepadAxis", pad: PAD, axis: GamepadAxis.LeftX, value};
}

function pointerMove(x: number, y: number): InputEvent {
    return {type: "pointerMove", x, y, ...NO_MODIFIERS};
}

describe("the last input device", () => {
    test("starts on keys, and a key press keeps the key hints", () => {
        const world = deviceWorld();
        expect(lastInputDeviceOf(world)).toBe(SwarmInputDevice.Keys);
        expect(deviceAfter(world, ...keyPress(Key.Z))).toBe(SwarmInputDevice.Keys);
    });

    test("a pad button press switches to the pad, and a key press switches back", () => {
        const world = deviceWorld();
        expect(deviceAfter(world, ...padPress(GamepadButton.North))).toBe(SwarmInputDevice.Pad);
        expect(deviceAfter(world, ...keyPress(Key.Z))).toBe(SwarmInputDevice.Keys);
    });

    test("a pad that is only connected stays on keys", () => {
        const world = deviceWorld();
        expect(deviceAfter(world, {type: "gamepadConnected", pad: PAD, id: PAD_ID, standardMapping: STANDARD_MAPPING})).toBe(SwarmInputDevice.Keys);
    });

    test("stick and trigger drift under their deadzones stays on keys; a tilted stick switches", () => {
        const world = deviceWorld();
        const settings = new GamepadSettings();
        expect(STICK_DRIFT < settings.stickDeadzone && TRIGGER_DRIFT < settings.triggerDeadzone).toBe(true);
        expect(deviceAfter(world, stick(STICK_DRIFT), stick(-STICK_DRIFT))).toBe(SwarmInputDevice.Keys);
        expect(deviceAfter(world, {type: "gamepadButton", pad: PAD, button: GamepadButton.RightTrigger, pressed: RELEASED, value: TRIGGER_DRIFT})).toBe(SwarmInputDevice.Keys);
        expect(deviceAfter(world, stick(STICK_TILT))).toBe(SwarmInputDevice.Pad);
    });

    test("on the pad, a nudged mouse stays put while a moved or clicked mouse switches to keys", () => {
        const world = deviceWorld();
        deviceAfter(world, pointerMove(POINTER_START, POINTER_START));
        expect(deviceAfter(world, ...padPress(GamepadButton.South))).toBe(SwarmInputDevice.Pad);
        expect(deviceAfter(world, pointerMove(POINTER_NUDGE, POINTER_START))).toBe(SwarmInputDevice.Pad);
        expect(deviceAfter(world, pointerMove(POINTER_FAR, POINTER_START))).toBe(SwarmInputDevice.Keys);
        expect(deviceAfter(world, ...padPress(GamepadButton.South))).toBe(SwarmInputDevice.Pad);
        expect(deviceAfter(world, {type: "pointerDown", button: PointerButton.Left, x: POINTER_FAR, y: POINTER_START, ...NO_MODIFIERS})).toBe(SwarmInputDevice.Keys);
    });
});
