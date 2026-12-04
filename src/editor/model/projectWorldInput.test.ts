import {describe, expect, test} from "../../engine/testing/harness";
import {GamepadAxis} from "../../engine/input/gamepadAxis";
import {GamepadButton} from "../../engine/input/gamepadButton";
import {NO_MODIFIERS} from "../../engine/input/inputEvent";
import type {InputEvent} from "../../engine/input/inputEvent";
import {Key} from "../../engine/input/key";
import {PointerButton} from "../../engine/input/pointerButton";
import {CELL_SCREEN_UNIT} from "./projectWorldFrames";
import {projectViewArea} from "./projectViewPointer";
import {ProjectWorldInput} from "./projectWorldInput";

const VIEW = {left: 10, top: 5, right: 50, bottom: 25};
const AREA = projectViewArea(VIEW, VIEW, {kind: "cells", columns: 40, rows: 20}, CELL_SCREEN_UNIT);
const FOCUSED = true;
const UNFOCUSED = false;
const PAD = 0;
const PAD_ID = "Xbox Wireless Controller (STANDARD GAMEPAD)";
const FOCUS_IN: InputEvent = {type: "focus", focused: true};
const FOCUS_OUT: InputEvent = {type: "focus", focused: false};
const KEY_A: InputEvent = {type: "keyDown", key: Key.A, repeat: false, ...NO_MODIFIERS};
const TYPED_A: InputEvent = {type: "text", text: "a"};
const CONNECTED: InputEvent = {type: "gamepadConnected", pad: PAD, id: PAD_ID, standardMapping: true};
const SOUTH_DOWN: InputEvent = {type: "gamepadButton", pad: PAD, button: GamepadButton.South, pressed: true, value: 1};
const STICK_RIGHT: InputEvent = {type: "gamepadAxis", pad: PAD, axis: GamepadAxis.LeftX, value: 0.75};

function move(x: number, y: number): InputEvent {
    return {type: "pointerMove", x, y, ...NO_MODIFIERS};
}

function down(x: number, y: number, button: PointerButton = PointerButton.Left): InputEvent {
    return {type: "pointerDown", button, x, y, ...NO_MODIFIERS};
}

function up(x: number, y: number, button: PointerButton = PointerButton.Left): InputEvent {
    return {type: "pointerUp", button, x, y, ...NO_MODIFIERS};
}

function wheel(x: number, y: number): InputEvent {
    return {type: "wheel", delta: 1, x, y, ...NO_MODIFIERS};
}

describe("ProjectWorldInput (what the editor app's Game view sends to the project's world)", () => {
    test("keys and text reach the project only while the Game view has focus; focus changes are sent first", () => {
        const input = new ProjectWorldInput();
        expect(input.forward({focused: UNFOCUSED, areaOrNone: AREA, events: [KEY_A, TYPED_A]})).toEqual([]);
        expect(input.forward({focused: FOCUSED, areaOrNone: AREA, events: [KEY_A, TYPED_A]})).toEqual([FOCUS_IN, KEY_A, TYPED_A]);
        expect(input.forward({focused: FOCUSED, areaOrNone: AREA, events: [FOCUS_OUT]})).toEqual([FOCUS_OUT]);
        expect(input.forward({focused: UNFOCUSED, areaOrNone: AREA, events: [KEY_A]})).toEqual([FOCUS_OUT]);
        expect(input.forward({focused: UNFOCUSED, areaOrNone: AREA, events: [KEY_A]})).toEqual([]);
    });

    test("a click on the view is sent mapped into the project's units in the frame that focuses it", () => {
        const input = new ProjectWorldInput();
        expect(input.forward({focused: FOCUSED, areaOrNone: AREA, events: [down(30, 15), up(30.5, 15)]})).toEqual([FOCUS_IN, down(20, 10), up(20.5, 10)]);
    });

    test("like the DOM editor's canvas, hover moves and wheel over the view are sent without focus, and nothing outside it", () => {
        const input = new ProjectWorldInput();
        expect(input.forward({focused: UNFOCUSED, areaOrNone: AREA, events: [move(12, 6), wheel(49, 24), move(60, 6), wheel(5, 6)]})).toEqual([move(2, 1), wheel(39, 19)]);
        expect(input.forward({focused: UNFOCUSED, areaOrNone: undefined, events: [move(12, 6)]})).toEqual([]);
    });

    test("a press on the view captures the pointer until every button is up; moves and releases outside are still sent", () => {
        const input = new ProjectWorldInput();
        const events = [down(20, 10), down(20, 10, PointerButton.Right), move(60, 30), up(60, 30), move(0, 0), up(0, 0, PointerButton.Right), move(60, 30)];
        expect(input.forward({focused: FOCUSED, areaOrNone: AREA, events})).toEqual([
            FOCUS_IN, down(10, 5), down(10, 5, PointerButton.Right), move(50, 25), up(50, 25), move(-10, -5), up(-10, -5, PointerButton.Right),
        ]);
    });

    test("a press that starts outside the view belongs to the editor: nothing is sent while it crosses the view", () => {
        const input = new ProjectWorldInput();
        expect(input.forward({focused: UNFOCUSED, areaOrNone: AREA, events: [down(5, 5), move(20, 10), wheel(20, 10), up(20, 10)]})).toEqual([]);
        expect(input.forward({focused: UNFOCUSED, areaOrNone: AREA, events: [move(20, 10)]})).toEqual([move(10, 5)]);
    });

    test("a panel floating over part of the view keeps presses, hovers and wheels there for the editor; a drag captured on the view still crosses it", () => {
        const input = new ProjectWorldInput();
        const covered = projectViewArea(VIEW, VIEW, {kind: "cells", columns: 40, rows: 20}, CELL_SCREEN_UNIT, [{left: 30, top: 5, right: 50, bottom: 15}]);
        expect(input.forward({focused: UNFOCUSED, areaOrNone: covered, events: [move(40, 10), wheel(40, 10), down(40, 10), up(40, 10)]})).toEqual([]);
        expect(input.forward({focused: FOCUSED, areaOrNone: covered, events: [down(20, 10), move(40, 10), up(40, 10)]})).toEqual([FOCUS_IN, down(10, 5), move(30, 5), up(30, 5)]);
    });

    test("gamepads: pad events are sent only with focus; gaining it announces the pads seen meanwhile with what they hold", () => {
        const input = new ProjectWorldInput();
        expect(input.forward({focused: UNFOCUSED, areaOrNone: AREA, events: [CONNECTED, SOUTH_DOWN, STICK_RIGHT]})).toEqual([]);
        expect(input.forward({focused: FOCUSED, areaOrNone: AREA, events: []})).toEqual([FOCUS_IN, CONNECTED, SOUTH_DOWN, STICK_RIGHT]);
        const released: InputEvent = {type: "gamepadButton", pad: PAD, button: GamepadButton.South, pressed: false, value: 0};
        expect(input.forward({focused: FOCUSED, areaOrNone: AREA, events: [released]})).toEqual([released]);
        expect(input.forward({focused: UNFOCUSED, areaOrNone: AREA, events: [{type: "gamepadDisconnected", pad: PAD}]})).toEqual([FOCUS_OUT]);
        expect(input.forward({focused: FOCUSED, areaOrNone: AREA, events: []})).toEqual([FOCUS_IN, {type: "gamepadDisconnected", pad: PAD}]);
    });

    test("a pad already announced is not announced again on the next focus, but a new world gets every pad again", () => {
        const input = new ProjectWorldInput();
        input.forward({focused: FOCUSED, areaOrNone: AREA, events: [CONNECTED, STICK_RIGHT]});
        input.forward({focused: UNFOCUSED, areaOrNone: AREA, events: []});
        expect(input.forward({focused: FOCUSED, areaOrNone: AREA, events: []})).toEqual([FOCUS_IN, STICK_RIGHT]);
        input.worldChanged();
        expect(input.forward({focused: FOCUSED, areaOrNone: AREA, events: []})).toEqual([CONNECTED, STICK_RIGHT]);
        expect(input.forward({focused: FOCUSED, areaOrNone: AREA, events: []})).toEqual([]);
    });
});
