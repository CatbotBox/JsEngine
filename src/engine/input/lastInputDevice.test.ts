import {describe, expect, test} from "../testing/harness";
import {focusChange, keyDown, padAxis, padConnected, padDown, padUp, pointerDown, pointerMove, pointerUp, touchDown, touchUp} from "../testing/inputEvents";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core/world";
import {GamepadAxis} from "./gamepadAxis";
import {GamepadButton} from "./gamepadButton";
import {Input} from "./input";
import {NO_MODIFIERS, PointerKind} from "./inputEvent";
import type {InputEvent} from "./inputEvent";
import {Key} from "./key";
import {InputDevice, lastInputDeviceOf} from "./lastInputDevice";
import {LastInputDeviceSystem} from "./lastInputDeviceSystem";
import {PointerButton} from "./pointerButton";
import {TOUCH_CONTROLS_PAD} from "./touchControlsCommands";

const DRIFT = 0.15, TILT = 0.6, TRIGGER_DRIFT = 0.05;
const {Keyboard, Gamepad, Touch} = InputDevice;
const PAD_PRESS = padDown(GamepadButton.South), KEY_PRESS = keyDown(Key.Z), TAP = [touchDown(10, 10), touchUp(10, 10)];
const PEN_CLICK: readonly InputEvent[] = [{...pointerDown(PointerButton.Left, 10, 10), pointerKind: PointerKind.Pen}, pointerUp(PointerButton.Left, 10, 10)];
const FINGER_DRAG: InputEvent = {type: "pointerMove", x: 10.4, y: 10, pointerKind: PointerKind.Touch, ...NO_MODIFIERS};

const SWITCHES: readonly (readonly [string, readonly (readonly [InputEvent | readonly InputEvent[], InputDevice])[]])[] = [
    ["a pad press switches to the gamepad and a key press back; focus and a connecting pad switch nothing",
        [[focusChange(false), Keyboard], [padConnected(), Keyboard], [PAD_PRESS, Gamepad], [padUp(GamepadButton.South), Gamepad], [KEY_PRESS, Keyboard]]],
    ["stick and trigger drift under their deadzones stays, a tilted stick switches",
        [[padAxis(GamepadAxis.LeftX, -DRIFT), Keyboard], [padUp(GamepadButton.RightTrigger, 0, TRIGGER_DRIFT), Keyboard], [padAxis(GamepadAxis.LeftX, -TILT), Gamepad]]],
    ["on the gamepad a nudged mouse stays, a moved or clicked one switches",
        [[PAD_PRESS, Gamepad], [padUp(GamepadButton.South), Gamepad], [pointerMove(10, 10), Gamepad], [pointerMove(10.4, 10), Gamepad], [pointerMove(13, 10), Keyboard], [PAD_PRESS, Gamepad], [pointerDown(PointerButton.Left, 13, 10), Keyboard]]],
    ["a tap or a dragged finger switches to touch, keys and pads away from it",
        [[TAP, Touch], [KEY_PRESS, Keyboard], [TAP, Touch], [PAD_PRESS, Gamepad], [FINGER_DRAG, Touch]]],
    ["on touch a pen counts as the mouse, which switches once it moves past the threshold",
        [[TAP, Touch], [PEN_CLICK, Keyboard], [TAP, Touch], [pointerMove(10.4, 10), Touch], [pointerMove(13, 10), Keyboard]]],
    ["the on-screen touch pad counts as touch, past the same deadzones as a real pad",
        [[padAxis(GamepadAxis.LeftX, DRIFT, TOUCH_CONTROLS_PAD), Keyboard], [padDown(GamepadButton.South, TOUCH_CONTROLS_PAD), Touch], [PAD_PRESS, Gamepad], [padAxis(GamepadAxis.LeftX, TILT, TOUCH_CONTROLS_PAD), Touch]]],
    ["the touch pad connecting means the touch controls show, so the device is touch",
        [[padConnected(TOUCH_CONTROLS_PAD), Touch], [padConnected(), Touch]]],
];

describe("the last input device", () => {
    for (const [name, steps] of SWITCHES) {
        test(name, () => {
            const world = new World({platform: new MemoryPlatform()});
            world.getOrCreateSystem(LastInputDeviceSystem);
            const input = world.resources.getOrCreate(Input);
            expect(steps.map(([events]) => {
                for (const event of [events].flat()) input.enqueue(event);
                world.step();
                return lastInputDeviceOf(world);
            })).toEqual(steps.map(([, device]) => device));
        });
    }

    test("is the keyboard in a world without the system", () => {
        expect(lastInputDeviceOf(new World({platform: new MemoryPlatform()}))).toBe(Keyboard);
    });
});
