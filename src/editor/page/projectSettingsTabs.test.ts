import {describe, expect, test} from "../../engine/testing/harness";
import {GamepadAxis} from "../../engine/input/gamepadAxis";
import {GamepadButton} from "../../engine/input/gamepadButton";
import {DEFAULT_GAMEPAD_AXIS_THRESHOLD} from "../../engine/input/inputMap";
import type {InputBinding} from "../model/inputMapDraft";
import {padCaptureSink} from "./projectSettingsTabs";
import type {UncapturedInputReason} from "./projectSettingsTabs";

const PAD = 0;
const OTHER_PAD = 1;
const UNNAMED_BUTTON = 20 as GamepadButton;
const STANDARD_MAPPING = true;
const NOT_STANDARD_MAPPING = false;

function capturing(): {readonly sink: ReturnType<typeof padCaptureSink>, readonly captured: InputBinding[], readonly uncaptured: UncapturedInputReason[]} {
    const captured: InputBinding[] = [];
    const uncaptured: UncapturedInputReason[] = [];
    const sink = padCaptureSink(binding => captured.push(binding), reason => uncaptured.push(reason));
    return {sink, captured, uncaptured};
}

function nextMicrotask(): Promise<void> {
    return new Promise(resolve => queueMicrotask(resolve));
}

describe("pad capture while listening", () => {
    test("a pad's state in the poll that connects it is ignored; the next press binds its button", async () => {
        const {sink, captured} = capturing();
        sink.enqueue({type: "gamepadConnected", pad: PAD, id: "pad", standardMapping: STANDARD_MAPPING});
        sink.enqueue({type: "gamepadButton", pad: PAD, button: GamepadButton.South, pressed: true, value: 1});
        sink.enqueue({type: "gamepadAxis", pad: PAD, axis: GamepadAxis.LeftX, value: 1});
        expect(captured).toEqual([]);
        await nextMicrotask();
        sink.enqueue({type: "gamepadButton", pad: PAD, button: GamepadButton.South, pressed: false, value: 0});
        sink.enqueue({type: "gamepadButton", pad: PAD, button: GamepadButton.East, pressed: true, value: 1});
        sink.enqueue({type: "gamepadButton", pad: PAD, button: GamepadButton.North, pressed: true, value: 1});
        expect(captured).toEqual([{kind: "gamepadButton", button: "East"}]);
    });

    test("a stick pushed past half way binds its axis and direction with the default threshold; small pushes do not", async () => {
        const {sink, captured} = capturing();
        sink.enqueue({type: "gamepadConnected", pad: OTHER_PAD, id: "pad", standardMapping: STANDARD_MAPPING});
        await nextMicrotask();
        sink.enqueue({type: "gamepadAxis", pad: OTHER_PAD, axis: GamepadAxis.RightY, value: -0.3});
        expect(captured).toEqual([]);
        sink.enqueue({type: "gamepadAxis", pad: OTHER_PAD, axis: GamepadAxis.RightY, value: -0.8});
        expect(captured).toEqual([{kind: "gamepadAxis", axis: "RightY", direction: "Negative", threshold: DEFAULT_GAMEPAD_AXIS_THRESHOLD}]);
    });

    test("a button with no engine name reports itself and keeps listening", async () => {
        const {sink, captured, uncaptured} = capturing();
        sink.enqueue({type: "gamepadConnected", pad: PAD, id: "pad", standardMapping: STANDARD_MAPPING});
        await nextMicrotask();
        sink.enqueue({type: "gamepadButton", pad: PAD, button: UNNAMED_BUTTON, pressed: true, value: 1});
        expect(uncaptured).toEqual(["noEngineName"]);
        sink.enqueue({type: "gamepadButton", pad: PAD, button: GamepadButton.Start, pressed: true, value: 1});
        expect(captured).toEqual([{kind: "gamepadButton", button: "Start"}]);
    });

    test("a pad without the standard mapping captures nothing: its presses and pushed sticks report the missing layout and listening goes on", async () => {
        const {sink, captured, uncaptured} = capturing();
        sink.enqueue({type: "gamepadConnected", pad: PAD, id: "Generic USB Joystick", standardMapping: NOT_STANDARD_MAPPING});
        await nextMicrotask();
        sink.enqueue({type: "gamepadButton", pad: PAD, button: GamepadButton.South, pressed: true, value: 1});
        sink.enqueue({type: "gamepadButton", pad: PAD, button: GamepadButton.South, pressed: false, value: 0});
        sink.enqueue({type: "gamepadButton", pad: PAD, button: UNNAMED_BUTTON, pressed: true, value: 1});
        sink.enqueue({type: "gamepadAxis", pad: PAD, axis: GamepadAxis.LeftX, value: 0.3});
        sink.enqueue({type: "gamepadAxis", pad: PAD, axis: GamepadAxis.LeftX, value: 0.9});
        expect(captured).toEqual([]);
        expect(uncaptured).toEqual(["padWithoutStandardLayout", "padWithoutStandardLayout", "padWithoutStandardLayout"]);
    });

    test("a standard pad still captures while a non-standard one is connected, and a slot reconnected with the standard mapping captures again", async () => {
        const {sink, captured, uncaptured} = capturing();
        sink.enqueue({type: "gamepadConnected", pad: PAD, id: "Generic USB Joystick", standardMapping: NOT_STANDARD_MAPPING});
        sink.enqueue({type: "gamepadConnected", pad: OTHER_PAD, id: "pad", standardMapping: STANDARD_MAPPING});
        await nextMicrotask();
        sink.enqueue({type: "gamepadDisconnected", pad: PAD});
        sink.enqueue({type: "gamepadConnected", pad: PAD, id: "pad", standardMapping: STANDARD_MAPPING});
        await nextMicrotask();
        sink.enqueue({type: "gamepadButton", pad: PAD, button: GamepadButton.West, pressed: true, value: 1});
        expect([captured, uncaptured]).toEqual([[{kind: "gamepadButton", button: "West"}], []]);
    });
});
