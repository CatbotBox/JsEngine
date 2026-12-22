import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core/world";
import {DebugWorld} from "../core/debugWorld";
import {System} from "../core/system";
import {GcSystem} from "../core/gcSystem";
import {RootSystemGroup} from "../core/rootSystemGroup";
import {Input} from "./input";
import type {InputAction} from "./input";
import {DEFAULT_GAMEPAD_AXIS_THRESHOLD} from "./inputMap";
import {inputMapOf} from "./inputMapDefinitions";
import type {InputActionDefinition} from "./inputMapDefinitions";
import {InputSystem} from "./inputSystem";
import {Key, keyForCharacter} from "./key";
import {PointerButton} from "./pointerButton";
import {CHROMIUM_GAMEPAD_AXIS_LIMIT, CHROMIUM_GAMEPAD_BUTTON_LIMIT, GAMEPAD_SLOT_LIMIT, NO_MODIFIERS, PointerKind} from "./inputEvent";
import {isInputEvent} from "./inputEventValidation";
import type {
    GamepadAxisEvent,
    GamepadButtonEvent,
    GamepadConnectedEvent,
    InputEvent,
    KeyDownEvent,
    KeyUpEvent,
    PointerDownEvent,
    PointerUpEvent,
} from "./inputEvent";
import {GamepadAxis, GamepadAxisDirection} from "./gamepadAxis";
import {GamepadButton} from "./gamepadButton";

const NOT_REPEATED = false;
const REPEATED = true;
const PAD_HELD = true;
const PAD_NOT_HELD = false;
const NO_VALUE = 0;
const PARTIAL_VALUE = 0.5;
const FULL_VALUE = 1;
const PAD_0 = 0;
const PAD_3 = 3;

const PAD_CONNECTED: GamepadConnectedEvent = {type: "gamepadConnected", pad: 0, id: "pad", standardMapping: true};
const PAD_BUTTON: GamepadButtonEvent = {type: "gamepadButton", pad: 0, button: GamepadButton.RightTrigger, pressed: true, value: 0.75};
const PAD_AXIS: GamepadAxisEvent = {type: "gamepadAxis", pad: 0, axis: GamepadAxis.LeftY, value: 0.5};
const GAMEPAD_EVENTS: readonly InputEvent[] = [PAD_CONNECTED, PAD_BUTTON, PAD_AXIS, {type: "gamepadDisconnected", pad: 0}];

function keyDown(key: Key, repeat: boolean = NOT_REPEATED): KeyDownEvent {
    return {type: "keyDown", key, repeat, ...NO_MODIFIERS};
}

function keyUp(key: Key): KeyUpEvent {
    return {type: "keyUp", key, ...NO_MODIFIERS};
}

function pointerDown(button: PointerButton, x: number, y: number): PointerDownEvent {
    return {type: "pointerDown", button, x, y, ...NO_MODIFIERS};
}

function pointerUp(button: PointerButton, x: number, y: number): PointerUpEvent {
    return {type: "pointerUp", button, x, y, ...NO_MODIFIERS};
}

function touchDown(x: number, y: number): PointerDownEvent {
    return {type: "pointerDown", button: PointerButton.Left, x, y, pointerKind: PointerKind.Touch, ...NO_MODIFIERS};
}

function touchUp(x: number, y: number): PointerUpEvent {
    return {type: "pointerUp", button: PointerButton.Left, x, y, pointerKind: PointerKind.Touch, ...NO_MODIFIERS};
}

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

    test("events enqueued while a frame is applied wait for the next one", () => {
        const input = new Input();
        frame(input, keyDown(Key.A));
        input.enqueue(keyUp(Key.A));
        expect(input.keyHeld(Key.A)).toBe(true);
        frame(input);
        expect(input.keyHeld(Key.A)).toBe(false);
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

        const events = frame(input, {type: "focus", focused: false});
        expect(events).toEqual([
            keyUp(Key.W),
            keyUp(Key.Shift),
            pointerUp(PointerButton.Right, 4, 5),
            {type: "focus", focused: false},
        ]);
        expect(input.focused).toBe(false);
        expect([input.keyHeld(Key.W), input.keyReleased(Key.W), input.buttonReleased(PointerButton.Right)]).toEqual([false, true, true]);

        expect(frame(input, keyUp(Key.W))).toEqual([]);
    });

    test("a repeated focus change is dropped; regaining focus releases nothing", () => {
        const input = new Input();
        expect(frame(input, {type: "focus", focused: true})).toEqual([]);
        frame(input, {type: "focus", focused: false});
        frame(input, keyDown(Key.A));
        expect(frame(input, {type: "focus", focused: true})).toEqual([{type: "focus", focused: true}]);
        expect(input.keyHeld(Key.A)).toBe(true);
    });

    test("a key autorepeating after focus returns counts as a fresh press", () => {
        const input = new Input();
        frame(input, keyDown(Key.D), {type: "focus", focused: false});
        const events = frame(input, {type: "focus", focused: true}, keyDown(Key.D, REPEATED));
        expect((events[1] as KeyDownEvent).repeat).toBe(false);
        expect(input.keyPressed(Key.D)).toBe(true);
    });
});

function inputWith(definitions: Readonly<Record<string, InputActionDefinition>>): Input {
    const input = new Input();
    input.useInputMap(inputMapOf(definitions));
    return input;
}

describe("Input pointer claim", () => {
    test("a claim hides buttons and the wheel from the game for one frame, the raw events stay", () => {
        const input = new Input();
        frame(input, pointerDown(PointerButton.Left, 1, 1), {type: "wheel", delta: 1, x: 1, y: 1, ...NO_MODIFIERS});
        input.claimPointer();
        expect([input.pointerClaimed, input.buttonPressed(PointerButton.Left), input.buttonHeld(PointerButton.Left), input.wheelDelta]).toEqual([true, false, false, 0]);
        expect(input.events.map(event => event.type)).toEqual(["pointerDown", "wheel"]);
        frame(input, pointerUp(PointerButton.Left, 1, 1));
        expect([input.pointerClaimed, input.buttonReleased(PointerButton.Left)]).toEqual([false, true]);
        input.claimPointer();
        expect(input.buttonReleased(PointerButton.Left)).toBe(false);
    });

    test("while the pointer is claimed, actions answer from their keys alone", () => {
        const input = inputWith({fire: {keys: [Key.Space], buttons: [PointerButton.Left]}, aim: {buttons: [PointerButton.Right]}});
        const fire = input.action("fire"), aim = input.action("aim");
        frame(input, pointerDown(PointerButton.Left, 1, 1), pointerDown(PointerButton.Right, 1, 1));
        input.claimPointer();
        expect([input.actionPressed(fire), input.actionHeld(fire), input.actionPressed(aim), input.actionHeld(aim)]).toEqual([false, false, false, false]);
        frame(input, keyDown(Key.Space));
        input.claimPointer();
        expect([input.actionPressed(fire), input.actionHeld(fire)]).toEqual([true, true]);
        frame(input, keyUp(Key.Space));
        input.claimPointer();
        expect([input.actionReleased(fire), input.actionHeld(fire)]).toEqual([true, false]);
        frame(input);
        expect([input.actionHeld(fire), input.actionPressed(fire), input.actionHeld(aim)]).toEqual([true, false, true]);
    });

    test("the releases a focus loss makes are marked as such for that frame, the host's own are not", () => {
        const input = new Input();
        frame(input, keyDown(Key.A), pointerDown(PointerButton.Left, 4, 5));
        const lost = frame(input, {type: "focus", focused: false});
        expect(lost.map(event => input.releasedByFocusLoss(event))).toEqual([true, true, false]);
        const released = lost[1];
        frame(input, {type: "focus", focused: true}, pointerDown(PointerButton.Left, 4, 5));
        expect(input.releasedByFocusLoss(released)).toBe(false);
        const [hostRelease] = frame(input, pointerUp(PointerButton.Left, 4, 5));
        expect(input.releasedByFocusLoss(hostRelease)).toBe(false);
    });
});

describe("Input taps", () => {
    test("a touch presses a tap action for its frame alone; a mouse click does not", () => {
        const input = inputWith({confirm: {keys: [Key.Enter], taps: true}});
        const confirm = input.action("confirm");
        frame(input, pointerDown(PointerButton.Left, 1, 1));
        expect([input.tapped, input.actionPressed(confirm), input.actionHeld(confirm)]).toEqual([false, false, false]);
        frame(input, pointerUp(PointerButton.Left, 1, 1), touchDown(2, 2));
        expect([input.tapped, input.actionPressed(confirm), input.actionHeld(confirm)]).toEqual([true, true, false]);
        frame(input);
        expect([input.tapped, input.actionPressed(confirm)]).toEqual([false, false]);
        frame(input, touchUp(2, 2));
        expect(input.actionReleased(confirm)).toBe(false);
    });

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

describe("Input keyboard claim", () => {
    test("a claim hides keys from the game for one frame, the raw events stay", () => {
        const input = new Input();
        frame(input, keyDown(Key.A));
        input.claimKeyboard();
        expect([input.keyboardClaimed, input.keyPressed(Key.A), input.keyHeld(Key.A)]).toEqual([true, false, false]);
        expect(input.events.map(event => event.type)).toEqual(["keyDown"]);
        frame(input, keyUp(Key.A));
        expect([input.keyboardClaimed, input.keyReleased(Key.A)]).toEqual([false, true]);
        input.claimKeyboard();
        expect(input.keyReleased(Key.A)).toBe(false);
    });

    test("while the keyboard is claimed, actions answer from their buttons alone", () => {
        const input = inputWith({fire: {keys: [Key.Space], buttons: [PointerButton.Left]}, start: {keys: [Key.Enter]}});
        const fire = input.action("fire"), start = input.action("start");
        frame(input, keyDown(Key.Space), keyDown(Key.Enter));
        input.claimKeyboard();
        expect([input.actionPressed(fire), input.actionHeld(fire), input.actionPressed(start), input.actionHeld(start)]).toEqual([false, false, false, false]);
        frame(input, pointerDown(PointerButton.Left, 1, 1));
        input.claimKeyboard();
        expect([input.actionPressed(fire), input.actionHeld(fire)]).toEqual([true, true]);
        frame(input, pointerUp(PointerButton.Left, 1, 1));
        input.claimKeyboard();
        expect([input.actionReleased(fire), input.actionHeld(fire)]).toEqual([true, false]);
        frame(input);
        expect([input.actionHeld(fire), input.actionPressed(fire), input.actionHeld(start), input.actionPressed(start)]).toEqual([true, false, true, false]);
    });

    test("with both devices claimed no action answers, and each claim lifts on its own next frame", () => {
        const input = inputWith({fire: {keys: [Key.Space], buttons: [PointerButton.Left]}});
        const fire = input.action("fire");
        frame(input, keyDown(Key.Space), pointerDown(PointerButton.Left, 1, 1));
        input.claimKeyboard();
        input.claimPointer();
        expect([input.actionPressed(fire), input.actionHeld(fire)]).toEqual([false, false]);
        frame(input);
        input.claimPointer();
        expect([input.keyboardClaimed, input.actionHeld(fire)]).toEqual([false, true]);
    });
});

describe("Input actions", () => {
    test("an action is held, pressed and released through any of its keys", () => {
        const input = inputWith({jump: {keys: [Key.Space, Key.W]}});
        const jump = input.action("jump");
        frame(input, keyDown(Key.W));
        expect([input.actionPressed(jump), input.actionHeld(jump), input.actionReleased(jump)]).toEqual([true, true, false]);
        frame(input);
        expect([input.actionPressed(jump), input.actionHeld(jump)]).toEqual([false, true]);
        frame(input, keyUp(Key.W));
        expect([input.actionReleased(jump), input.actionHeld(jump)]).toEqual([true, false]);
    });

    test("a second key of a held action neither presses it again nor releases it early", () => {
        const input = inputWith({jump: {keys: [Key.Space, Key.W]}});
        const jump = input.action("jump");
        frame(input, keyDown(Key.Space));
        frame(input, keyDown(Key.W));
        expect(input.actionPressed(jump)).toBe(false);
        frame(input, keyUp(Key.Space));
        expect([input.actionReleased(jump), input.actionHeld(jump)]).toEqual([false, true]);
        frame(input, keyUp(Key.W));
        expect(input.actionReleased(jump)).toBe(true);
    });

    test("a tap inside one frame presses and releases the action", () => {
        const input = inputWith({fire: {keys: [Key.F]}});
        const fire = input.action("fire");
        frame(input, keyDown(Key.F), keyUp(Key.F));
        expect([input.actionPressed(fire), input.actionReleased(fire), input.actionHeld(fire)]).toEqual([true, true, false]);
    });

    test("a key repeat does not press an action again", () => {
        const input = inputWith({fire: {keys: [Key.F]}});
        const fire = input.action("fire");
        frame(input, keyDown(Key.F));
        frame(input, keyDown(Key.F, REPEATED));
        expect(input.actionPressed(fire)).toBe(false);
    });

    test("one key may drive several actions; a new map takes effect on the held state at once", () => {
        const input = inputWith({left: {keys: [Key.A, Key.Left]}, strafe: {keys: [Key.A]}});
        const left = input.action("left"), strafe = input.action("strafe");
        frame(input, keyDown(Key.A));
        expect([input.actionPressed(left), input.actionPressed(strafe)]).toEqual([true, true]);
        input.useInputMap(inputMapOf({strafe: {keys: [Key.D]}, left: {keys: [Key.A]}}));
        expect([input.actionHeld(strafe), input.actionHeld(left)]).toEqual([false, true]);
    });

    test("losing focus releases actions", () => {
        const input = inputWith({jump: {keys: [Key.Space]}});
        const jump = input.action("jump");
        frame(input, keyDown(Key.Space));
        frame(input, {type: "focus", focused: false});
        expect([input.actionReleased(jump), input.actionHeld(jump)]).toEqual([true, false]);
    });

    test("an action name the map lacks, or resolving before any map, throws instead of reading as never pressed", () => {
        expect(() => new Input().action("jump")).toThrow("Input has no InputMap to resolve the action \"jump\" from");
        expect(() => inputWith({jump: {keys: [Key.Space]}}).action("jmup")).toThrow("The InputMap has no action named \"jmup\"; add it to the input map (it has \"jump\")");
    });
});

function actionTransitions(input: Input, action: InputAction): boolean[] {
    return [input.actionPressed(action), input.actionHeld(action), input.actionReleased(action)];
}

function padFrame(input: Input, action: InputAction, held: boolean, value: number, ...events: InputEvent[]): void {
    frame(input, ...events);
    input.applyPadBindingState(action, held, value);
}

function claimBoth(input: Input): void {
    input.claimKeyboard();
    input.claimPointer();
}

describe("Input action values", () => {
    test("a held key reads 1 and a released one 0", () => {
        const input = inputWith({jump: {keys: [Key.Space]}});
        const jump = input.action("jump");
        expect(input.actionValue(jump)).toBe(NO_VALUE);
        frame(input, keyDown(Key.Space));
        expect(input.actionValue(jump)).toBe(FULL_VALUE);
        frame(input, keyUp(Key.Space));
        expect(input.actionValue(jump)).toBe(NO_VALUE);
    });

    test("a claimed keyboard or pointer contributes 0", () => {
        const input = inputWith({fire: {keys: [Key.Space]}, aim: {buttons: [PointerButton.Right]}});
        const fire = input.action("fire"), aim = input.action("aim");
        frame(input, keyDown(Key.Space), pointerDown(PointerButton.Right, 1, 1));
        input.claimKeyboard();
        expect([input.actionValue(fire), input.actionValue(aim)]).toEqual([NO_VALUE, FULL_VALUE]);
        frame(input);
        input.claimPointer();
        expect([input.actionValue(fire), input.actionValue(aim)]).toEqual([FULL_VALUE, NO_VALUE]);
    });

    test("the pad value reads under both claims, and a held key outranks it", () => {
        const input = inputWith({fire: {keys: [Key.Space]}});
        const fire = input.action("fire");
        padFrame(input, fire, PAD_NOT_HELD, PARTIAL_VALUE);
        expect(input.actionValue(fire)).toBe(PARTIAL_VALUE);
        padFrame(input, fire, PAD_NOT_HELD, PARTIAL_VALUE, keyDown(Key.Space));
        expect(input.actionValue(fire)).toBe(FULL_VALUE);
        claimBoth(input);
        expect(input.actionValue(fire)).toBe(PARTIAL_VALUE);
    });
});

describe("Input pad binding state", () => {
    test("a pad hold presses, holds and releases the action, each transition for one frame", () => {
        const input = inputWith({jump: {gamepadButtons: [GamepadButton.South]}});
        const jump = input.action("jump");
        padFrame(input, jump, PAD_HELD, FULL_VALUE);
        expect([...actionTransitions(input, jump), input.actionValue(jump)]).toEqual([true, true, false, FULL_VALUE]);
        padFrame(input, jump, PAD_HELD, FULL_VALUE);
        expect(actionTransitions(input, jump)).toEqual([false, true, false]);
        padFrame(input, jump, PAD_NOT_HELD, NO_VALUE);
        expect([...actionTransitions(input, jump), input.actionValue(jump)]).toEqual([false, false, true, NO_VALUE]);
        padFrame(input, jump, PAD_NOT_HELD, NO_VALUE);
        expect(actionTransitions(input, jump)).toEqual([false, false, false]);
    });

    test("a pad hold answers with both devices claimed", () => {
        const input = inputWith({fire: {keys: [Key.Space], buttons: [PointerButton.Left], gamepadButtons: [GamepadButton.RightTrigger]}});
        const fire = input.action("fire");
        padFrame(input, fire, PAD_HELD, FULL_VALUE, keyDown(Key.Space), pointerDown(PointerButton.Left, 1, 1));
        claimBoth(input);
        expect(actionTransitions(input, fire)).toEqual([true, true, false]);
        padFrame(input, fire, PAD_HELD, FULL_VALUE, keyUp(Key.Space), pointerUp(PointerButton.Left, 1, 1));
        claimBoth(input);
        expect(actionTransitions(input, fire)).toEqual([false, true, false]);
        padFrame(input, fire, PAD_NOT_HELD, NO_VALUE);
        claimBoth(input);
        expect(actionTransitions(input, fire)).toEqual([false, false, true]);
    });

    test("with one device claimed, a pad hold still answers next to the other device", () => {
        const input = inputWith({fire: {keys: [Key.Space], buttons: [PointerButton.Left], gamepadButtons: [GamepadButton.South]}});
        const fire = input.action("fire");
        padFrame(input, fire, PAD_HELD, FULL_VALUE, keyDown(Key.Space));
        input.claimPointer();
        expect(actionTransitions(input, fire)).toEqual([true, true, false]);
        padFrame(input, fire, PAD_NOT_HELD, NO_VALUE);
        input.claimKeyboard();
        expect(actionTransitions(input, fire)).toEqual([false, false, true]);
    });

    test("a key and a pad holding one action press it once and release it when the last lets go", () => {
        const input = inputWith({jump: {keys: [Key.Space], gamepadButtons: [GamepadButton.South]}});
        const jump = input.action("jump");
        padFrame(input, jump, PAD_HELD, FULL_VALUE, keyDown(Key.Space));
        expect(actionTransitions(input, jump)).toEqual([true, true, false]);
        padFrame(input, jump, PAD_HELD, FULL_VALUE, keyUp(Key.Space));
        expect(actionTransitions(input, jump)).toEqual([false, true, false]);
        padFrame(input, jump, PAD_NOT_HELD, NO_VALUE);
        expect(actionTransitions(input, jump)).toEqual([false, false, true]);
    });

    test("a rebind keeps a held pad's state, so the next frame makes no second press; a new action starts released at 0", () => {
        const input = inputWith({jump: {gamepadButtons: [GamepadButton.South]}});
        const jump = input.action("jump");
        padFrame(input, jump, PAD_HELD, FULL_VALUE);
        input.useInputMap(inputMapOf({fire: {keys: [Key.F]}, jump: {gamepadButtons: [GamepadButton.South, GamepadButton.East]}}));
        expect([input.actionHeld(jump), input.actionValue(jump)]).toEqual([true, FULL_VALUE]);
        padFrame(input, jump, PAD_HELD, FULL_VALUE);
        expect(actionTransitions(input, jump)).toEqual([false, true, false]);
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

    test("a DebugWorld keeps both default systems in its rebuilt root group", () => {
        const world = new DebugWorld({platform: new MemoryPlatform()});
        const root = world.getOrCreateSystem(RootSystemGroup);
        expect(root.systems.some(system => system instanceof InputSystem)).toBe(true);
        expect(root.systems.some(system => system instanceof GcSystem)).toBe(true);
        expect(root.systems.includes(world.tryGetSystem(GcSystem)!)).toBe(true);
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

describe("Input host text events", () => {
    test("paste, clipboard and composition events reach the frame's events in order and touch no key or button state", () => {
        const input = new Input();
        const events: InputEvent[] = [
            {type: "composition", text: "k", caret: 1},
            {type: "paste", text: "p"},
            {type: "clipboard", command: "cut"},
        ];
        expect(frame(input, ...events)).toEqual(events);
        expect([input.keyHeld(Key.V), input.keyboardClaimed]).toEqual([false, false]);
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
            {type: "focus", focused: false},
            {type: "paste", text: "two\nlines"},
            {type: "clipboard", command: "cut"},
            {type: "composition", text: "かな", caret: 2},
            {type: "composition", text: "😀x", caret: 1},
            {type: "composition", text: "", caret: 0},
        ];
        expect(valid.every(isInputEvent)).toBe(true);

        expect(isInputEvent({type: "paste"})).toBe(false);
        expect(isInputEvent({type: "clipboard", command: "copy"})).toBe(false);
        expect(isInputEvent({type: "composition", text: "かな", caret: 3})).toBe(false);
        expect(isInputEvent({type: "composition", text: "😀", caret: 2})).toBe(false);
        expect(isInputEvent({type: "composition", text: "ab", caret: 0.5})).toBe(false);
        expect(isInputEvent({type: "composition", text: "ab", caret: -1})).toBe(false);
        expect(isInputEvent({type: "composition", text: 1, caret: 0})).toBe(false);
        expect(isInputEvent({...keyDown(Key.Up), key: "hyper"})).toBe(false);
        expect(isInputEvent({type: "keyDown", key: Key.Up, ...NO_MODIFIERS})).toBe(false);
        expect(isInputEvent({...pointerDown(PointerButton.Left, 0, 0), button: 3})).toBe(false);
        expect(isInputEvent({type: "pointerMove", x: Number.NaN, y: 0, ...NO_MODIFIERS})).toBe(false);
        expect(isInputEvent({type: "wheel", delta: 1, x: 0, y: 0, ctrl: false})).toBe(false);
        expect(isInputEvent({type: "focus", focused: "yes"})).toBe(false);
        expect(isInputEvent({type: "toString"})).toBe(false);
        expect(isInputEvent(null)).toBe(false);
        expect(isInputEvent("keyDown")).toBe(false);
    });

    test("accepts gamepad events and rejects out-of-range or non-integer indices, bad values and missing fields", () => {
        const valid: InputEvent[] = [...GAMEPAD_EVENTS, {...PAD_BUTTON, pad: GAMEPAD_SLOT_LIMIT - 1, button: CHROMIUM_GAMEPAD_BUTTON_LIMIT - 1, value: 0}];
        expect(valid.every(isInputEvent)).toBe(true);
        expect(isInputEvent({...PAD_AXIS, axis: CHROMIUM_GAMEPAD_AXIS_LIMIT - 1, value: -1})).toBe(true);

        expect(isInputEvent({...PAD_CONNECTED, pad: GAMEPAD_SLOT_LIMIT})).toBe(false);
        expect(isInputEvent({...PAD_CONNECTED, pad: -1})).toBe(false);
        expect(isInputEvent({...PAD_CONNECTED, pad: 0.5})).toBe(false);
        expect(isInputEvent({...PAD_CONNECTED, id: 3})).toBe(false);
        expect(isInputEvent({type: "gamepadConnected", pad: 0, id: "pad"})).toBe(false);
        expect(isInputEvent({type: "gamepadDisconnected"})).toBe(false);
        expect(isInputEvent({...PAD_BUTTON, button: CHROMIUM_GAMEPAD_BUTTON_LIMIT})).toBe(false);
        expect(isInputEvent({...PAD_BUTTON, button: 1.5})).toBe(false);
        expect(isInputEvent({...PAD_BUTTON, value: Number.NaN})).toBe(false);
        expect(isInputEvent({...PAD_BUTTON, value: 1.5})).toBe(false);
        expect(isInputEvent({...PAD_BUTTON, value: -0.5})).toBe(false);
        expect(isInputEvent({...PAD_BUTTON, pressed: 1})).toBe(false);
        expect(isInputEvent({type: "gamepadButton", pad: 0, button: GamepadButton.South, value: 1})).toBe(false);
        expect(isInputEvent({...PAD_AXIS, axis: CHROMIUM_GAMEPAD_AXIS_LIMIT})).toBe(false);
        expect(isInputEvent({...PAD_AXIS, axis: -1})).toBe(false);
        expect(isInputEvent({...PAD_AXIS, value: -1.5})).toBe(false);
        expect(isInputEvent({...PAD_AXIS, value: Number.POSITIVE_INFINITY})).toBe(false);
        expect(isInputEvent({type: "gamepadAxis", pad: 0, axis: GamepadAxis.LeftX})).toBe(false);
    });
});

describe("Input gamepad events", () => {
    test("pass through events in order and touch no key or button state", () => {
        const input = new Input();
        const events: InputEvent[] = [...GAMEPAD_EVENTS, keyDown(Key.A)];
        expect(frame(input, ...events)).toEqual(events);
        expect([input.keyHeld(Key.A), input.buttonHeld(PointerButton.Left)]).toEqual([true, false]);
    });
});
