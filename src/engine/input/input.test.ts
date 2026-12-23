import {describe, expect, test} from "../testing/harness";
import {focusChange, keyDown, keyUp, NOT_REPEATED, pointerDown, pointerUp, REPEATED, touchDown, touchUp} from "../testing/inputEvents";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core/world";
import {System} from "../core/system";
import {RootSystemGroup} from "../core/rootSystemGroup";
import {Input} from "./input";
import {DEFAULT_GAMEPAD_AXIS_THRESHOLD} from "./inputMap";
import {inputMapOf} from "./inputMapDefinitions";
import type {InputActionDefinition} from "./inputMapDefinitions";
import {InputSystem} from "./inputSystem";
import {Key, keyForCharacter} from "./key";
import {PointerButton} from "./pointerButton";
import {CHROMIUM_GAMEPAD_AXIS_LIMIT, CHROMIUM_GAMEPAD_BUTTON_LIMIT, GAMEPAD_SLOT_LIMIT, NO_MODIFIERS} from "./inputEvent";
import {isInputEvent} from "./inputEventValidation";
import type {GamepadAxisEvent, GamepadButtonEvent, GamepadConnectedEvent, InputEvent, KeyDownEvent} from "./inputEvent";
import {GamepadAxis, GamepadAxisDirection} from "./gamepadAxis";
import {GamepadButton} from "./gamepadButton";

const PAD_HELD = true;
const NO_VALUE = 0;
const PARTIAL_VALUE = 0.5;
const FULL_VALUE = 1;
const PAD_0 = 0;
const PAD_3 = 3;

const PAD_CONNECTED: GamepadConnectedEvent = {type: "gamepadConnected", pad: 0, id: "pad", standardMapping: true};
const PAD_BUTTON: GamepadButtonEvent = {type: "gamepadButton", pad: 0, button: GamepadButton.RightTrigger, pressed: true, value: 0.75};
const PAD_AXIS: GamepadAxisEvent = {type: "gamepadAxis", pad: 0, axis: GamepadAxis.LeftY, value: 0.5};
const GAMEPAD_EVENTS: readonly InputEvent[] = [PAD_CONNECTED, PAD_BUTTON, PAD_AXIS, {type: "gamepadDisconnected", pad: 0}];

function frame(input: Input, ...events: InputEvent[]): readonly InputEvent[] {
    for (const event of events) input.enqueue(event);
    input.beginFrame();
    return input.events;
}

describe("Input frames", () => {
    test("queued events wait for the next frame and are applied in order", () => {
        const input = new Input();
        input.enqueue(keyDown(Key.A));
        input.enqueue({type: "text", text: "a"});
        expect(input.keyHeld(Key.A)).toBe(false);
        expect(input.events).toEqual([]);

        input.beginFrame();
        expect(input.events).toEqual([keyDown(Key.A), {type: "text", text: "a"}]);
        expect(input.keyHeld(Key.A)).toBe(true);
    });

    test("pressed and released are true for exactly one frame, held in between", () => {
        const input = new Input();
        frame(input, keyDown(Key.Space));
        expect([input.keyPressed(Key.Space), input.keyHeld(Key.Space), input.keyReleased(Key.Space)]).toEqual([true, true, false]);
        frame(input);
        expect([input.keyPressed(Key.Space), input.keyHeld(Key.Space), input.events.length]).toEqual([false, true, 0]);
        frame(input, keyUp(Key.Space));
        expect([input.keyPressed(Key.Space), input.keyHeld(Key.Space), input.keyReleased(Key.Space)]).toEqual([false, false, true]);
        frame(input);
        expect(input.keyReleased(Key.Space)).toBe(false);
    });

    test("a press and release inside one frame is pressed and released but not held", () => {
        const input = new Input();
        frame(input, keyDown(Key.Q), keyUp(Key.Q));
        expect([input.keyPressed(Key.Q), input.keyReleased(Key.Q), input.keyHeld(Key.Q)]).toEqual([true, true, false]);
    });

    test("repeat follows the held state, whatever the host said", () => {
        const input = new Input();
        const events = frame(input, keyDown(Key.W, REPEATED), keyDown(Key.W, NOT_REPEATED), keyDown(Key.W, REPEATED));
        expect(events.map(event => (event as KeyDownEvent).repeat)).toEqual([false, true, true]);
        expect(input.keyPressed(Key.W)).toBe(true);
    });

    test("a key-up for a key that is not held is dropped", () => {
        const input = new Input();
        expect(frame(input, keyUp(Key.E))).toEqual([]);
        expect(input.keyReleased(Key.E)).toBe(false);
    });
});

describe("Input pointer", () => {
    test("position follows every pointer event, buttons keep held/pressed/released per frame", () => {
        const input = new Input();
        frame(input, pointerDown(PointerButton.Left, 3, 4));
        expect([input.pointerX, input.pointerY]).toEqual([3, 4]);
        expect([input.buttonPressed(PointerButton.Left), input.buttonHeld(PointerButton.Left)]).toEqual([true, true]);
        expect(input.buttonHeld(PointerButton.Right)).toBe(false);

        frame(input, {type: "pointerMove", x: 5.5, y: 6.25, ...NO_MODIFIERS});
        expect([input.pointerX, input.pointerY, input.buttonPressed(PointerButton.Left)]).toEqual([5.5, 6.25, false]);

        frame(input, pointerUp(PointerButton.Left, 7, 8));
        expect([input.buttonReleased(PointerButton.Left), input.buttonHeld(PointerButton.Left)]).toEqual([true, false]);
        expect([input.pointerX, input.pointerY]).toEqual([7, 8]);
    });

    test("a second down for a held button and an up for a free one are dropped, the position still moves", () => {
        const input = new Input();
        frame(input, pointerDown(PointerButton.Middle, 1, 1));
        expect(frame(input, pointerDown(PointerButton.Middle, 2, 2), pointerUp(PointerButton.Right, 3, 3))).toEqual([]);
        expect([input.pointerX, input.pointerY]).toEqual([3, 3]);
        expect(input.buttonPressed(PointerButton.Middle)).toBe(false);
    });

    test("wheel deltas add up within a frame and reset on the next", () => {
        const input = new Input();
        const wheel = (delta: number): InputEvent => ({type: "wheel", delta, x: 2, y: 9, ...NO_MODIFIERS});
        frame(input, wheel(1), wheel(1), wheel(-0.5));
        expect(input.wheelDelta).toBe(1.5);
        expect([input.pointerX, input.pointerY]).toEqual([2, 9]);
        frame(input);
        expect(input.wheelDelta).toBe(0);
    });
});

describe("Input focus", () => {
    test("losing focus releases every held key and button with events, then reports the loss", () => {
        const input = new Input();
        frame(input, keyDown(Key.W), keyDown(Key.Shift), pointerDown(PointerButton.Right, 4, 5));
        expect(input.focused).toBe(true);

        const events = frame(input, focusChange(false));
        expect(events).toEqual([
            keyUp(Key.W),
            keyUp(Key.Shift),
            pointerUp(PointerButton.Right, 4, 5),
            focusChange(false),
        ]);
        expect(input.focused).toBe(false);
        expect([input.keyHeld(Key.W), input.keyReleased(Key.W), input.buttonReleased(PointerButton.Right)]).toEqual([false, true, true]);

        expect(frame(input, keyUp(Key.W))).toEqual([]);
    });

    test("a repeated focus change is dropped; regaining focus releases nothing", () => {
        const input = new Input();
        expect(frame(input, focusChange(true))).toEqual([]);
        frame(input, focusChange(false));
        frame(input, keyDown(Key.A));
        expect(frame(input, focusChange(true))).toEqual([focusChange(true)]);
        expect(input.keyHeld(Key.A)).toBe(true);
    });

    test("a key autorepeating after focus returns counts as a fresh press", () => {
        const input = new Input();
        frame(input, keyDown(Key.D), focusChange(false));
        const events = frame(input, focusChange(true), keyDown(Key.D, REPEATED));
        expect((events[1] as KeyDownEvent).repeat).toBe(false);
        expect(input.keyPressed(Key.D)).toBe(true);
    });
});

function inputWith(definitions: Readonly<Record<string, InputActionDefinition>>): Input {
    const input = new Input();
    input.useInputMap(inputMapOf(definitions));
    return input;
}

describe("Input claims", () => {
    test("claiming the pointer or the keyboard hides its state from the game for one frame, the raw events stay", () => {
        const input = new Input();
        const visible = () => [input.buttonPressed(PointerButton.Left), input.buttonHeld(PointerButton.Left), input.wheelDelta, input.keyPressed(Key.A), input.keyHeld(Key.A)];
        frame(input, pointerDown(PointerButton.Left, 1, 1), {type: "wheel", delta: 1, x: 1, y: 1, ...NO_MODIFIERS}, keyDown(Key.A));
        expect(visible()).toEqual([true, true, 1, true, true]);
        input.claimPointer();
        expect([input.pointerClaimed, input.keyboardClaimed, visible()]).toEqual([true, false, [false, false, 0, true, true]]);
        input.claimKeyboard();
        expect([input.keyboardClaimed, visible()]).toEqual([true, [false, false, 0, false, false]]);
        expect(input.events.map(event => event.type)).toEqual(["pointerDown", "wheel", "keyDown"]);

        const released = () => [input.buttonReleased(PointerButton.Left), input.keyReleased(Key.A)];
        frame(input, pointerUp(PointerButton.Left, 1, 1), keyUp(Key.A));
        expect([input.pointerClaimed, input.keyboardClaimed, released()]).toEqual([false, false, [true, true]]);
        input.claimPointer();
        input.claimKeyboard();
        expect(released()).toEqual([false, false]);
    });

    test("the releases a focus loss makes are marked as such for that frame, the host's own are not", () => {
        const input = new Input();
        frame(input, keyDown(Key.A), pointerDown(PointerButton.Left, 4, 5));
        const lost = frame(input, focusChange(false));
        expect(lost.map(event => input.releasedByFocusLoss(event))).toEqual([true, true, false]);
        const released = lost[1];
        frame(input, focusChange(true), pointerDown(PointerButton.Left, 4, 5));
        expect(input.releasedByFocusLoss(released)).toBe(false);
        const [hostRelease] = frame(input, pointerUp(PointerButton.Left, 4, 5));
        expect(input.releasedByFocusLoss(hostRelease)).toBe(false);
    });
});

describe("Input taps", () => {
    test("a claimed tap presses nothing; a pointer claim alone leaves the tap", () => {
        const input = inputWith({confirm: {taps: true}});
        const confirm = input.action("confirm");
        frame(input, touchDown(1, 1));
        input.claimPointer();
        expect(input.actionPressed(confirm)).toBe(true);
        input.claimTap();
        expect([input.tapped, input.actionPressed(confirm)]).toEqual([false, false]);
    });

    test("touches going down are events of tap actions, and only of tap actions", () => {
        const input = inputWith({confirm: {taps: true}, fire: {keys: [Key.Space]}});
        const confirm = input.action("confirm"), fire = input.action("fire");
        expect([input.isActionEvent(touchDown(1, 1), confirm), input.isActionEvent(touchUp(1, 1), confirm)]).toEqual([true, false]);
        expect([input.isActionEvent(pointerDown(PointerButton.Left, 1, 1), confirm), input.isActionEvent(touchDown(1, 1), fire)]).toEqual([false, false]);
    });
});

describe("Input actions", () => {
    test("one key may drive several actions; a new map takes effect on the held state at once", () => {
        const input = inputWith({left: {keys: [Key.A, Key.Left]}, strafe: {keys: [Key.A]}});
        const left = input.action("left"), strafe = input.action("strafe");
        frame(input, keyDown(Key.A));
        expect([input.actionPressed(left), input.actionPressed(strafe)]).toEqual([true, true]);
        input.useInputMap(inputMapOf({strafe: {keys: [Key.D]}, left: {keys: [Key.A]}}));
        expect([input.actionHeld(strafe), input.actionHeld(left)]).toEqual([false, true]);
    });

    test("resolving an action before there is any map throws", () => {
        expect(() => new Input().action("jump")).toThrow("Input has no InputMap to resolve the action \"jump\" from");
    });
});

describe("Input pad binding state", () => {
    test("a rebind keeps a held pad's state, so the next frame makes no second press; a new action starts released at 0", () => {
        const input = inputWith({jump: {gamepadButtons: [GamepadButton.South]}});
        const jump = input.action("jump");
        frame(input);
        input.applyPadBindingState(jump, PAD_HELD, FULL_VALUE);
        input.useInputMap(inputMapOf({fire: {keys: [Key.F]}, jump: {gamepadButtons: [GamepadButton.South, GamepadButton.East]}}));
        expect([input.actionHeld(jump), input.actionValue(jump)]).toEqual([true, FULL_VALUE]);
        frame(input);
        input.applyPadBindingState(jump, PAD_HELD, FULL_VALUE);
        expect([input.actionPressed(jump), input.actionHeld(jump), input.actionReleased(jump)]).toEqual([false, true, false]);
        const fire = input.action("fire");
        expect([input.actionHeld(fire), input.actionValue(fire)]).toEqual([false, NO_VALUE]);
    });

    test("compiled pad bindings are copies the evaluator reads by action index", () => {
        const map = inputMapOf({jump: {gamepadButtons: [GamepadButton.South]}, steer: {gamepadAxes: [{axis: GamepadAxis.LeftX, direction: GamepadAxisDirection.Negative}]}});
        const input = new Input();
        input.useInputMap(map);
        const jump = input.action("jump"), steer = input.action("steer");
        map.actions[1].gamepadAxes[0].threshold = FULL_VALUE;
        map.actions[0].gamepadButtons.push(GamepadButton.East);
        expect(input.actionCount).toBe(2);
        expect([input.actionGamepadButtons(jump), input.actionGamepadAxes(jump)]).toEqual([[GamepadButton.South], []]);
        expect(input.actionGamepadAxes(steer)).toEqual([{axis: GamepadAxis.LeftX, direction: GamepadAxisDirection.Negative, threshold: DEFAULT_GAMEPAD_AXIS_THRESHOLD}]);
    });
});

describe("Input.isActionEvent with pad events", () => {
    test("matches a bound pad button on any pad, pressed or released, and any value of a bound axis", () => {
        const input = inputWith({jump: {gamepadButtons: [GamepadButton.South]}, steer: {gamepadAxes: [{axis: GamepadAxis.LeftX, direction: GamepadAxisDirection.Negative}]}});
        const jump = input.action("jump"), steer = input.action("steer");
        const southDown: GamepadButtonEvent = {type: "gamepadButton", pad: PAD_3, button: GamepadButton.South, pressed: true, value: FULL_VALUE};
        const steerRight: GamepadAxisEvent = {type: "gamepadAxis", pad: PAD_0, axis: GamepadAxis.LeftX, value: PARTIAL_VALUE};
        expect([input.isActionEvent(southDown, jump), input.isActionEvent({...southDown, pad: PAD_0, pressed: false, value: NO_VALUE}, jump)]).toEqual([true, true]);
        expect(input.isActionEvent({...southDown, button: GamepadButton.East}, jump)).toBe(false);
        expect([input.isActionEvent(steerRight, steer), input.isActionEvent({...steerRight, axis: GamepadAxis.LeftY}, steer)]).toEqual([true, false]);
        expect([input.isActionEvent(southDown, steer), input.isActionEvent(steerRight, jump), input.isActionEvent(PAD_CONNECTED, jump)]).toEqual([false, false, false]);
    });
});

class EventProbeSystem extends System {
    public seen: InputEvent[][] = [];

    onUpdate(): void {
        this.seen.push([...this.world.resources.getOrCreate(Input).events]);
    }
}

describe("InputSystem", () => {
    test("runs first in the root group, so every system sees this frame's events", () => {
        const world = new World({platform: new MemoryPlatform()});
        const probe = world.getOrCreateSystem(EventProbeSystem);
        const root = world.getOrCreateSystem(RootSystemGroup);
        expect(root.systems[0]).toBeInstanceOf(InputSystem);

        const input = world.resources.getOrCreate(Input);
        input.enqueue(keyDown(Key.A));
        root.update();
        root.update();
        expect(probe.seen).toEqual([[keyDown(Key.A)], []]);
    });
});

describe("keyForCharacter", () => {
    test("letters, digits and punctuation type their own key; shifted US symbols name their base key", () => {
        expect(keyForCharacter("a")).toEqual({key: Key.A, shift: false});
        expect(keyForCharacter("A")).toEqual({key: Key.A, shift: true});
        expect(keyForCharacter("7")).toEqual({key: Key.Num7, shift: false});
        expect(keyForCharacter(" ")).toEqual({key: Key.Space, shift: false});
        expect(keyForCharacter("[")).toEqual({key: Key.BracketLeft, shift: false});
        expect(keyForCharacter("{")).toEqual({key: Key.BracketLeft, shift: true});
        expect(keyForCharacter("_")).toEqual({key: Key.Minus, shift: true});
        expect(keyForCharacter("!")).toEqual({key: Key.Num1, shift: true});
        expect(keyForCharacter("é")).toBeUndefined();
        expect(keyForCharacter("ab")).toBeUndefined();
    });
});

describe("isInputEvent", () => {
    test("accepts every event shape and rejects wrong fields", () => {
        const valid: InputEvent[] = [
            keyDown(Key.Up),
            keyUp(Key.Up),
            {type: "text", text: "x"},
            pointerDown(PointerButton.Left, 0.5, 2),
            pointerUp(PointerButton.Right, 0, 0),
            {type: "pointerMove", x: 1, y: 1, ...NO_MODIFIERS},
            {type: "wheel", delta: -1, x: 1, y: 1, ...NO_MODIFIERS},
            focusChange(false),
            {type: "paste", text: "two\nlines"},
            {type: "clipboard", command: "cut"},
            {type: "composition", text: "かな", caret: 2},
            {type: "composition", text: "😀x", caret: 1},
            {type: "composition", text: "", caret: 0},
        ];
        expect(valid.every(isInputEvent)).toBe(true);

        const invalid: readonly unknown[] = [
            {type: "paste"},
            {type: "clipboard", command: "copy"},
            {type: "composition", text: "かな", caret: 3},
            {type: "composition", text: "😀", caret: 2},
            {type: "composition", text: "ab", caret: 0.5},
            {type: "composition", text: "ab", caret: -1},
            {type: "composition", text: 1, caret: 0},
            {...keyDown(Key.Up), key: "hyper"},
            {type: "keyDown", key: Key.Up, ...NO_MODIFIERS},
            {...pointerDown(PointerButton.Left, 0, 0), button: 3},
            {type: "pointerMove", x: Number.NaN, y: 0, ...NO_MODIFIERS},
            {type: "wheel", delta: 1, x: 0, y: 0, ctrl: false},
            {type: "focus", focused: "yes"},
            {type: "toString"},
            null,
            "keyDown",
        ];
        expect(invalid.filter(event => isInputEvent(event))).toEqual([]);
    });

    test("accepts gamepad events and rejects out-of-range or non-integer indices, bad values and missing fields", () => {
        const valid: InputEvent[] = [...GAMEPAD_EVENTS, {...PAD_BUTTON, pad: GAMEPAD_SLOT_LIMIT - 1, button: CHROMIUM_GAMEPAD_BUTTON_LIMIT - 1, value: 0}];
        expect(valid.every(isInputEvent)).toBe(true);
        expect(isInputEvent({...PAD_AXIS, axis: CHROMIUM_GAMEPAD_AXIS_LIMIT - 1, value: -1})).toBe(true);

        const invalid: readonly unknown[] = [
            {...PAD_CONNECTED, pad: GAMEPAD_SLOT_LIMIT},
            {...PAD_CONNECTED, pad: -1},
            {...PAD_CONNECTED, pad: 0.5},
            {...PAD_CONNECTED, id: 3},
            {type: "gamepadConnected", pad: 0, id: "pad"},
            {type: "gamepadDisconnected"},
            {...PAD_BUTTON, button: CHROMIUM_GAMEPAD_BUTTON_LIMIT},
            {...PAD_BUTTON, button: 1.5},
            {...PAD_BUTTON, value: Number.NaN},
            {...PAD_BUTTON, value: 1.5},
            {...PAD_BUTTON, value: -0.5},
            {...PAD_BUTTON, pressed: 1},
            {type: "gamepadButton", pad: 0, button: GamepadButton.South, value: 1},
            {...PAD_AXIS, axis: CHROMIUM_GAMEPAD_AXIS_LIMIT},
            {...PAD_AXIS, axis: -1},
            {...PAD_AXIS, value: -1.5},
            {...PAD_AXIS, value: Number.POSITIVE_INFINITY},
            {type: "gamepadAxis", pad: 0, axis: GamepadAxis.LeftX},
        ];
        expect(invalid.filter(event => isInputEvent(event))).toEqual([]);
    });
});

describe("Input events without state", () => {
    test("host text and gamepad events reach the frame's events in order and touch no key or button state", () => {
        const input = new Input();
        const events: InputEvent[] = [{type: "composition", text: "k", caret: 1}, {type: "paste", text: "p"}, {type: "clipboard", command: "cut"}, ...GAMEPAD_EVENTS];
        expect(frame(input, ...events)).toEqual(events);
        expect([input.holdsKeyOrButton, input.keyboardClaimed]).toEqual([false, false]);
    });
});
