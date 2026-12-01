import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core/world";
import {System} from "../core/system";
import {RootSystemGroup} from "../core/rootSystemGroup";
import {createSystems} from "../core/createSystems";
import {actionAxis} from "./actionAxis";
import {actionStepWithoutKeyDown} from "./actionStepWithoutKeyDown";
import {GamepadAxis, GamepadAxisDirection} from "./gamepadAxis";
import {GamepadButton} from "./gamepadButton";
import {DEFAULT_STICK_DEADZONE_FRACTION, GamepadSettings} from "./gamepadSettings";
import {GamepadStickRepeats} from "./gamepadStickRepeats";
import {GAMEPAD_SYSTEMS} from "./gamepadSystems";
import {Input} from "./input";
import type {InputAction} from "./input";
import {inputMapOf} from "./inputMapDefinitions";
import {resolveInputActions} from "./inputActionResolution";
import type {ResolvedInputActions} from "./inputActionResolution";
import {Key} from "./key";
import {NO_MODIFIERS} from "./inputEvent";
import type {GamepadAxisEvent, GamepadButtonEvent, GamepadConnectedEvent, InputEvent} from "./inputEvent";

const PAD_0 = 0;
const PAD_1 = 1;
const PRESSED = true;
const NOT_PRESSED = false;
const STANDARD_MAPPING = true;
const FULL_PRESS = 1;
const NO_PRESS = 0;
const NO_VALUE = 0;
const FULL_VALUE = 1;
const RIGHT_THRESHOLD = 0.5;
const STICK_AT_REST = 0;
const STICK_BELOW_THRESHOLD = 0.3;
const STICK_PAST_THRESHOLD = 0.9;
const NOT_REPEATED = false;
const DIGITS = 5;
const ACTIONS = {right: "right", left: "left"} as const;
const REPEAT_DELAY_MS = 100;
const REPEAT_INTERVAL_MS = 30;
const FRAME_MS = 20;
const FRAMES_BEFORE_DELAY = 4;
const FRAMES_THROUGH_DELAY = FRAMES_BEFORE_DELAY + 1;
const FRAMES_PAST_TWO_DELAYS = 2 * FRAMES_THROUGH_DELAY;
const FRAMES_PARTWAY_TO_DELAY = FRAMES_BEFORE_DELAY - 1;
const LONG_FRAME_MS = 1000;
const SHORTER_REPEAT_DELAY_MS = 60;
const LONGER_REPEAT_INTERVAL_MS = 50;
const FOCUSED = true;
const UNFOCUSED = false;

function connected(pad: number): GamepadConnectedEvent {
    return {type: "gamepadConnected", pad, id: "pad", standardMapping: STANDARD_MAPPING};
}

function press(pad: number, button: GamepadButton): GamepadButtonEvent {
    return {type: "gamepadButton", pad, button, pressed: PRESSED, value: FULL_PRESS};
}

function release(pad: number, button: GamepadButton): GamepadButtonEvent {
    return {type: "gamepadButton", pad, button, pressed: NOT_PRESSED, value: NO_PRESS};
}

function stickX(pad: number, value: number): GamepadAxisEvent {
    return {type: "gamepadAxis", pad, axis: GamepadAxis.LeftX, value};
}

function deadzonedStick(value: number): number {
    return (value - DEFAULT_STICK_DEADZONE_FRACTION) / (FULL_VALUE - DEFAULT_STICK_DEADZONE_FRACTION);
}

class ActionProbeSystem extends System {
    public action: InputAction | undefined;
    public readonly seen: (boolean | number)[][] = [];

    override priority(): number {
        return 0;
    }

    onUpdate(): void {
        const action = this.action;
        if (action === undefined) return;
        const input = this.world.resources.getOrCreate(Input);
        this.seen.push([input.actionPressed(action), input.actionHeld(action), input.actionValue(action)]);
    }
}

class PadWorld {
    public readonly world = new World({platform: new MemoryPlatform()});
    public readonly input: Input;
    public readonly actions: ResolvedInputActions<typeof ACTIONS>;
    public readonly probe: ActionProbeSystem;
    private readonly root: RootSystemGroup;

    public constructor() {
        this.world.resources.insert(inputMapOf({
            right: {gamepadButtons: [GamepadButton.South], gamepadAxes: [{axis: GamepadAxis.LeftX, direction: GamepadAxisDirection.Positive, threshold: RIGHT_THRESHOLD}]},
            left: {keys: [Key.A]},
        }));
        createSystems(this.world, GAMEPAD_SYSTEMS);
        this.actions = resolveInputActions(this.world, ACTIONS);
        this.input = this.world.resources.get(Input);
        this.probe = this.world.getOrCreateSystem(ActionProbeSystem);
        this.probe.action = this.actions.right;
        this.root = this.world.getOrCreateSystem(RootSystemGroup);
    }

    public tick(...events: InputEvent[]): void {
        for (const event of events) this.input.enqueue(event);
        this.root.update();
    }

    public rightTransitions(): boolean[] {
        const right = this.actions.right;
        return [this.input.actionPressed(right), this.input.actionHeld(right), this.input.actionReleased(right)];
    }
}

describe("applyGamepadActions through GAMEPAD_SYSTEMS", () => {
    test("a bound pad button presses the action at value 1 before a game system at priority 0 reads it, and its release releases it", () => {
        const pads = new PadWorld();
        pads.tick(connected(PAD_0), press(PAD_0, GamepadButton.South));
        expect(pads.probe.seen).toEqual([[true, true, FULL_VALUE]]);
        pads.tick();
        expect(pads.rightTransitions()).toEqual([false, true, false]);
        pads.tick(release(PAD_0, GamepadButton.South));
        expect([...pads.rightTransitions(), pads.input.actionValue(pads.actions.right)]).toEqual([false, false, true, NO_VALUE]);
    });

    test("a pad button pressed and released within one tick presses and releases the action in that tick", () => {
        const pads = new PadWorld();
        pads.tick(connected(PAD_0), press(PAD_0, GamepadButton.South), release(PAD_0, GamepadButton.South));
        expect(pads.rightTransitions()).toEqual([true, false, true]);
        pads.tick();
        expect(pads.rightTransitions()).toEqual([false, false, false]);
    });

    test("a full stick holds a binding whose threshold is 1", () => {
        const pads = new PadWorld();
        pads.input.actionGamepadAxes(pads.actions.right)[0].threshold = FULL_VALUE;
        pads.tick(connected(PAD_0), stickX(PAD_0, FULL_VALUE));
        expect(pads.input.actionHeld(pads.actions.right)).toBe(true);
    });

    test("a stick below the binding's threshold gives a value without holding, and past it holds", () => {
        const pads = new PadWorld();
        pads.tick(connected(PAD_0), stickX(PAD_0, STICK_BELOW_THRESHOLD));
        const partial = pads.input.actionValue(pads.actions.right);
        expect(partial).toBeGreaterThan(NO_VALUE);
        expect(partial).toBeCloseTo(deadzonedStick(STICK_BELOW_THRESHOLD), DIGITS);
        expect(pads.rightTransitions()).toEqual([false, false, false]);
        pads.tick(stickX(PAD_0, STICK_PAST_THRESHOLD));
        expect(pads.rightTransitions()).toEqual([true, true, false]);
        expect(pads.input.actionValue(pads.actions.right)).toBeCloseTo(deadzonedStick(STICK_PAST_THRESHOLD), DIGITS);
        pads.tick(stickX(PAD_0, -STICK_PAST_THRESHOLD));
        expect([...pads.rightTransitions(), pads.input.actionValue(pads.actions.right)]).toEqual([false, false, true, NO_VALUE]);
    });

    test("the strongest binding over every pad gives the value", () => {
        const pads = new PadWorld();
        pads.tick(connected(PAD_0), connected(PAD_1), stickX(PAD_0, STICK_BELOW_THRESHOLD), press(PAD_1, GamepadButton.South));
        expect([pads.input.actionHeld(pads.actions.right), pads.input.actionValue(pads.actions.right)]).toEqual([true, FULL_VALUE]);
        pads.tick(release(PAD_1, GamepadButton.South), stickX(PAD_1, -STICK_PAST_THRESHOLD));
        expect(pads.input.actionValue(pads.actions.right)).toBeCloseTo(deadzonedStick(STICK_BELOW_THRESHOLD), DIGITS);
    });

    test("losing focus releases a held pad action", () => {
        const pads = new PadWorld();
        pads.tick(connected(PAD_0), press(PAD_0, GamepadButton.South), stickX(PAD_0, STICK_PAST_THRESHOLD));
        pads.tick({type: "focus", focused: false});
        expect([...pads.rightTransitions(), pads.input.actionValue(pads.actions.right)]).toEqual([false, false, true, NO_VALUE]);
    });

    test("actionAxis subtracts a keyboard action on the other side from the stick", () => {
        const pads = new PadWorld();
        const axis = () => actionAxis(pads.input, pads.actions.right, pads.actions.left);
        pads.tick(connected(PAD_0), stickX(PAD_0, STICK_PAST_THRESHOLD));
        expect(axis()).toBeCloseTo(deadzonedStick(STICK_PAST_THRESHOLD), DIGITS);
        pads.tick({type: "keyDown", key: Key.A, repeat: NOT_REPEATED, ...NO_MODIFIERS});
        expect(axis()).toBeCloseTo(deadzonedStick(STICK_PAST_THRESHOLD) - FULL_VALUE, DIGITS);
        pads.tick(stickX(PAD_0, STICK_AT_REST));
        expect(axis()).toBe(-FULL_VALUE);
    });
});

class RepeatWorld {
    public readonly world = new World({platform: new MemoryPlatform()});
    public readonly settings = new GamepadSettings();
    public readonly input: Input;
    public readonly actions: ResolvedInputActions<typeof ACTIONS>;

    public constructor() {
        this.world.resources.insert(inputMapOf({
            right: {keys: [Key.D], gamepadButtons: [GamepadButton.DPadRight], gamepadAxes: [{axis: GamepadAxis.LeftX, direction: GamepadAxisDirection.Positive, threshold: RIGHT_THRESHOLD}]},
            left: {keys: [Key.A]},
        }));
        this.settings.stickRepeatDelayMs = REPEAT_DELAY_MS;
        this.settings.stickRepeatIntervalMs = REPEAT_INTERVAL_MS;
        this.world.resources.insert(this.settings);
        createSystems(this.world, GAMEPAD_SYSTEMS);
        this.actions = resolveInputActions(this.world, ACTIONS);
        this.input = this.world.resources.get(Input);
        this.tick(connected(PAD_0));
    }

    public tick(...events: InputEvent[]): boolean {
        return this.tickFor(FRAME_MS, ...events);
    }

    public tickFor(deltaMs: number, ...events: InputEvent[]): boolean {
        for (const event of events) this.input.enqueue(event);
        this.world.step(deltaMs);
        return this.world.resources.get(GamepadStickRepeats).repeated(this.actions.right);
    }

    public repeatsOver(frames: number): boolean[] {
        const repeats: boolean[] = [];
        for (let frame = 0; frame < frames; frame++) repeats.push(this.tick());
        return repeats;
    }

    public repeatsUntilDelay(): boolean[] {
        return this.repeatsOver(FRAMES_THROUGH_DELAY);
    }

    public stepsRight(): boolean {
        return actionStepWithoutKeyDown(this.world, this.actions.right);
    }
}

const NO_REPEATS_THEN_ONE = [false, false, false, false, true];
const REPEATS_WITH_CARRIED_OVERSHOOT = [false, true, true, false, true, true];
const REPEATS_AFTER_LONG_FRAME = [true, false, true];
const REPEATS_AT_LONGER_INTERVAL = [false, true];

function focus(focused: boolean): InputEvent {
    return {type: "focus", focused};
}

describe("stick repeats of an action held by a stick binding", () => {
    test("a held stick does not repeat before the delay, repeats once at it, and the repeat is not a press", () => {
        const pads = new RepeatWorld();
        expect(pads.tick(stickX(PAD_0, STICK_PAST_THRESHOLD))).toBe(false);
        expect(pads.repeatsOver(FRAMES_BEFORE_DELAY).includes(true)).toBe(false);
        expect(pads.tick()).toBe(true);
        expect([pads.input.actionPressed(pads.actions.right), pads.input.actionHeld(pads.actions.right)]).toEqual([false, true]);
        expect(pads.tick()).toBe(false);
    });

    test("after the delay it repeats once per interval, carrying the overshoot into the next interval", () => {
        const pads = new RepeatWorld();
        pads.tick(stickX(PAD_0, STICK_PAST_THRESHOLD));
        expect(pads.repeatsUntilDelay()).toEqual(NO_REPEATS_THEN_ONE);
        expect(pads.repeatsOver(REPEATS_WITH_CARRIED_OVERSHOOT.length)).toEqual(REPEATS_WITH_CARRIED_OVERSHOOT);
    });

    test("a frame longer than the interval repeats once and keeps the interval's phase", () => {
        const pads = new RepeatWorld();
        pads.tick(stickX(PAD_0, STICK_PAST_THRESHOLD));
        pads.repeatsUntilDelay();
        expect(pads.tickFor(LONG_FRAME_MS)).toBe(true);
        expect(pads.repeatsOver(REPEATS_AFTER_LONG_FRAME.length)).toEqual(REPEATS_AFTER_LONG_FRAME);
    });

    test("a held D-pad button never repeats", () => {
        const pads = new RepeatWorld();
        expect(pads.tick(press(PAD_0, GamepadButton.DPadRight))).toBe(false);
        expect(pads.repeatsOver(FRAMES_PAST_TWO_DELAYS).includes(true)).toBe(false);
    });

    test("a D-pad and the stick on the same action: the D-pad press steps once; repeats only while the stick is past its threshold", () => {
        const pads = new RepeatWorld();
        pads.tick(press(PAD_0, GamepadButton.DPadRight));
        expect(pads.stepsRight()).toBe(true);
        pads.tick();
        expect(pads.stepsRight()).toBe(false);
        expect(pads.repeatsOver(FRAMES_PAST_TWO_DELAYS).includes(true)).toBe(false);
        expect(pads.tick(stickX(PAD_0, STICK_PAST_THRESHOLD))).toBe(false);
        expect(pads.repeatsUntilDelay()).toEqual(NO_REPEATS_THEN_ONE);
        expect(pads.stepsRight()).toBe(true);
        expect(pads.tick(stickX(PAD_0, STICK_AT_REST))).toBe(false);
        expect(pads.repeatsOver(FRAMES_PAST_TWO_DELAYS).includes(true)).toBe(false);
        expect(pads.input.actionHeld(pads.actions.right)).toBe(true);
    });

    test("bringing the stick back below its threshold resets the timer", () => {
        const pads = new RepeatWorld();
        pads.tick(stickX(PAD_0, STICK_PAST_THRESHOLD));
        pads.repeatsOver(FRAMES_PARTWAY_TO_DELAY);
        expect(pads.tick(stickX(PAD_0, STICK_BELOW_THRESHOLD))).toBe(false);
        expect(pads.tick(stickX(PAD_0, STICK_PAST_THRESHOLD))).toBe(false);
        expect(pads.repeatsUntilDelay()).toEqual(NO_REPEATS_THEN_ONE);
    });

    test("losing focus resets the timer", () => {
        const pads = new RepeatWorld();
        pads.tick(stickX(PAD_0, STICK_PAST_THRESHOLD));
        pads.repeatsOver(FRAMES_PARTWAY_TO_DELAY);
        expect(pads.tick(focus(UNFOCUSED))).toBe(false);
        expect(pads.tick(focus(FOCUSED), stickX(PAD_0, STICK_PAST_THRESHOLD))).toBe(false);
        expect(pads.repeatsUntilDelay()).toEqual(NO_REPEATS_THEN_ONE);
    });

    test("disconnecting the pad resets the timer", () => {
        const pads = new RepeatWorld();
        pads.tick(stickX(PAD_0, STICK_PAST_THRESHOLD));
        pads.repeatsOver(FRAMES_PARTWAY_TO_DELAY);
        expect(pads.tick({type: "gamepadDisconnected", pad: PAD_0})).toBe(false);
        expect(pads.tick(connected(PAD_0), stickX(PAD_0, STICK_PAST_THRESHOLD))).toBe(false);
        expect(pads.repeatsUntilDelay()).toEqual(NO_REPEATS_THEN_ONE);
    });

    test("changing the delay or the interval takes effect on the next frame", () => {
        const pads = new RepeatWorld();
        pads.tick(stickX(PAD_0, STICK_PAST_THRESHOLD));
        pads.repeatsOver(FRAMES_PARTWAY_TO_DELAY);
        pads.settings.stickRepeatDelayMs = SHORTER_REPEAT_DELAY_MS;
        expect(pads.tick()).toBe(true);
        pads.settings.stickRepeatIntervalMs = LONGER_REPEAT_INTERVAL_MS;
        expect(pads.repeatsOver(REPEATS_AT_LONGER_INTERVAL.length)).toEqual(REPEATS_AT_LONGER_INTERVAL);
    });
});
