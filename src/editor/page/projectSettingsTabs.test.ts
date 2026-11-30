import {describe, expect, test} from "../../engine/testing/harness";
import {GamepadAxis} from "../../engine/input/gamepadAxis";
import {GamepadButton} from "../../engine/input/gamepadButton";
import {DEFAULT_GAMEPAD_AXIS_THRESHOLD} from "../../engine/input/inputMap";
import type {InputBinding} from "./inputMapDraft";
import {padCaptureSink} from "./projectSettingsTabs";

const PAD = 0;
const OTHER_PAD = 1;
const UNNAMED_BUTTON = 20 as GamepadButton;

function capturing(): {readonly sink: ReturnType<typeof padCaptureSink>, readonly captured: InputBinding[], readonly unnamed: () => number} {
    const captured: InputBinding[] = [];
    let unnamedCount = 0;
    const sink = padCaptureSink(binding => captured.push(binding), () => unnamedCount++);
    return {sink, captured, unnamed: () => unnamedCount};
}

function nextMicrotask(): Promise<void> {
    return new Promise(resolve => queueMicrotask(resolve));
}

describe("pad capture while listening", () => {
    test("a pad's state in the poll that connects it is ignored; the next press binds its button", async () => {
        const {sink, captured} = capturing();
        sink.enqueue({type: "gamepadConnected", pad: PAD, id: "pad", standardMapping: true});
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
        sink.enqueue({type: "gamepadConnected", pad: OTHER_PAD, id: "pad", standardMapping: true});
        await nextMicrotask();
        sink.enqueue({type: "gamepadAxis", pad: OTHER_PAD, axis: GamepadAxis.RightY, value: -0.3});
        expect(captured).toEqual([]);
        sink.enqueue({type: "gamepadAxis", pad: OTHER_PAD, axis: GamepadAxis.RightY, value: -0.8});
        expect(captured).toEqual([{kind: "gamepadAxis", axis: "RightY", direction: "Negative", threshold: DEFAULT_GAMEPAD_AXIS_THRESHOLD}]);
    });

    test("a button with no engine name reports itself and keeps listening", async () => {
        const {sink, captured, unnamed} = capturing();
        sink.enqueue({type: "gamepadConnected", pad: PAD, id: "pad", standardMapping: false});
        await nextMicrotask();
        sink.enqueue({type: "gamepadButton", pad: PAD, button: UNNAMED_BUTTON, pressed: true, value: 1});
        expect(unnamed()).toBe(1);
        sink.enqueue({type: "gamepadButton", pad: PAD, button: GamepadButton.Start, pressed: true, value: 1});
        expect(captured).toEqual([{kind: "gamepadButton", button: "Start"}]);
    });
});
