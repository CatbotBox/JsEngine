import {beforeEach, describe, expect, test} from "../testing/harness";
import {FOCUS_GAINED, FOCUS_LOST, keyDown, keyUp, padAxis, padConnected, padDown, padUp, pointerDown, pointerMove, pointerUp, touchDown, touchUp} from "../testing/inputEvents";
import {GamepadAxis} from "../input/gamepadAxis";
import {GamepadButton} from "../input/gamepadButton";
import {NO_MODIFIERS} from "../input/inputEvent";
import type {InputEvent} from "../input/inputEvent";
import {Key} from "../input/key";
import {PointerButton} from "../input/pointerButton";
import {HostedWorldInput} from "./hostedWorldInput";
import type {HostedWorldInputFrame} from "./hostedWorldInput";
import {HostedWorldInputQueue} from "./hostedWorldInputQueue";
import {hostedWorldViewArea} from "./hostedWorldViewArea";

const VIEW_RECT = {x: 10, y: 5, width: 20, height: 10, clipLeft: 0, clipTop: 0, clipRight: 25, clipBottom: 100};
const VIEW_FRAMES = {size: {width: 320, height: 160}, screenUnit: {x: 8, y: 16}, hidden: false};
const POINTER_LEFT = pointerMove(-1, -1);
const FIRST_TICK = 1;

let input: HostedWorldInput;

function forwarded(events: readonly InputEvent[], frame: Partial<HostedWorldInputFrame> = {}): InputEvent[] {
    const received: InputEvent[] = [];
    input.forward({
        events, areaOrNone: hostedWorldViewArea(VIEW_RECT, 1, VIEW_FRAMES), hovered: true, focused: false, takesWheel: true,
        pressedButtons: new Set([PointerButton.Left]), acceptedKeys: new Set(events), ...frame,
    }, {enqueue: event => received.push(event)});
    return received;
}

function wheel(x: number, y: number): InputEvent {
    return {type: "wheel", x, y, delta: 1, ...NO_MODIFIERS};
}

beforeEach(() => {
    input = new HostedWorldInput();
});

describe("HostedWorldInput", () => {
    test("maps the pointer into the child's screen units, and forwards nothing from outside the visible part", () => {
        expect(forwarded([pointerMove(9, 6), pointerMove(12, 7), wheel(12, 7), pointerMove(26, 7), wheel(26, 7)])).toEqual([pointerMove(4, 2), wheel(4, 2)]);
        expect(forwarded([pointerMove(26, 7)], {hovered: false})).toEqual([POINTER_LEFT]);
        expect(forwarded([pointerMove(27, 7)], {hovered: false})).toEqual([]);
    });

    test("a wheel the view does not take stays with the page", () => {
        expect(forwarded([wheel(12, 7)], {takesWheel: false})).toEqual([]);
    });

    test("a press on the view keeps the pointer until the last button is up; one elsewhere, or on something over the view, never reaches the child", () => {
        expect(forwarded([touchDown(12, 7), pointerMove(50, 5), touchUp(50, 5)])).toEqual([touchDown(4, 2), pointerMove(80, 0), touchUp(80, 0)]);
        expect(forwarded([pointerDown(PointerButton.Left, 1, 1), pointerMove(12, 7), pointerUp(PointerButton.Left, 12, 7)])).toEqual([]);
        expect(forwarded([pointerDown(PointerButton.Left, 12, 7), pointerUp(PointerButton.Left, 12, 7)], {hovered: false, pressedButtons: new Set()})).toEqual([POINTER_LEFT]);
    });

    test("a pointer up arrives also when the view is no longer laid out", () => {
        forwarded([pointerDown(PointerButton.Left, 12, 7)]);
        expect(forwarded([pointerUp(PointerButton.Left, 12, 7)], {areaOrNone: undefined, hovered: false})).toEqual([pointerUp(PointerButton.Left, 4, 2), POINTER_LEFT]);
    });

    test("keys and text arrive only with the focus, and only keys the page gave to the view", () => {
        const text: InputEvent = {type: "text", text: "a"}, events = [keyDown(Key.A), text, keyUp(Key.A)];
        expect(forwarded(events)).toEqual([]);
        expect(forwarded(events, {focused: true})).toEqual([FOCUS_GAINED, ...events]);
        expect(forwarded([keyDown(Key.Escape)], {focused: true, acceptedKeys: new Set()})).toEqual([]);
        expect(forwarded([keyUp(Key.B)])).toEqual([FOCUS_LOST]);
    });

    test("a gamepad arrives with the focus, in the state it is in by then", () => {
        forwarded([padConnected(), padDown(GamepadButton.South), padDown(GamepadButton.East), padUp(GamepadButton.East), padAxis(GamepadAxis.LeftX, 0.5)]);
        expect(forwarded([padUp(GamepadButton.South)], {focused: true})).toEqual([FOCUS_GAINED, padConnected(), padDown(GamepadButton.South), padAxis(GamepadAxis.LeftX, 0.5), padUp(GamepadButton.South)]);
        forwarded([{type: "gamepadDisconnected", pad: 0}]);
        expect(forwarded([], {focused: true})).toEqual([FOCUS_GAINED, {type: "gamepadDisconnected", pad: 0}]);
    });
});

describe("HostedWorldInputQueue", () => {
    test("holds events back while the child does not tick, moves only as the last of them", () => {
        const queue = new HostedWorldInputQueue(), received: InputEvent[] = [];
        const sink = {enqueue: (event: InputEvent) => received.push(event)};
        queue.enqueue(keyDown(Key.A));
        queue.deliver(sink, FIRST_TICK);
        for (const x of [1, 2, 3]) queue.enqueue(pointerMove(x, 0));
        queue.deliver(sink, FIRST_TICK);
        expect(received).toEqual([keyDown(Key.A)]);
        queue.deliver(sink, FIRST_TICK + 1);
        expect(received).toEqual([keyDown(Key.A), pointerMove(3, 0)]);
    });
});
