import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core/world";
import {createSystems} from "../core/createSystems";
import {actionStepWithoutKeyDown} from "./actionStepWithoutKeyDown";
import {GamepadAxis, GamepadAxisDirection} from "./gamepadAxis";
import {GamepadButton} from "./gamepadButton";
import {DEFAULT_STICK_REPEAT_DELAY_MS, DEFAULT_STICK_REPEAT_INTERVAL_MS} from "./gamepadSettings";
import {GamepadStickRepeats} from "./gamepadStickRepeats";
import {GAMEPAD_SYSTEMS} from "./gamepadSystems";
import {Input} from "./input";
import {inputMapOf} from "./inputMapDefinitions";
import {resolveInputActions} from "./inputActionResolution";
import type {ResolvedInputActions} from "./inputActionResolution";
import {Key} from "./key";
import {NO_MODIFIERS} from "./inputEvent";
import type {InputEvent} from "./inputEvent";

const PAD_0 = 0;
const PRESSED = true;
const FULL_PRESS = 1;
const STANDARD_MAPPING = true;
const NOT_REPEATED = false;
const STICK_THRESHOLD = 0.5;
const STICK_PAST_THRESHOLD = 0.9;
const WITH_GAMEPAD_SYSTEMS = true;
const WITHOUT_GAMEPAD_SYSTEMS = false;
const ACTIONS = {step: "step", other: "other"} as const;
const SHORT_FRAME_MS = 1;

class StepWorld {
    public readonly world = new World({platform: new MemoryPlatform()});
    public readonly input: Input;
    public readonly actions: ResolvedInputActions<typeof ACTIONS>;

    public constructor(gamepadSystems: boolean = WITH_GAMEPAD_SYSTEMS) {
        this.world.resources.insert(inputMapOf({
            step: {
                keys: [Key.D],
                gamepadButtons: [GamepadButton.DPadRight],
                gamepadAxes: [{axis: GamepadAxis.RightX, direction: GamepadAxisDirection.Positive, threshold: STICK_THRESHOLD}],
            },
            other: {keys: [Key.A]},
        }));
        if (gamepadSystems) createSystems(this.world, GAMEPAD_SYSTEMS);
        this.actions = resolveInputActions(this.world, ACTIONS);
        this.input = this.world.resources.get(Input);
    }

    public tick(...events: InputEvent[]): boolean {
        return this.tickFor(SHORT_FRAME_MS, ...events);
    }

    public tickFor(deltaMs: number, ...events: InputEvent[]): boolean {
        for (const event of events) this.input.enqueue(event);
        this.world.step(deltaMs);
        return actionStepWithoutKeyDown(this.world, this.actions.step);
    }
}

function connected(): InputEvent {
    return {type: "gamepadConnected", pad: PAD_0, id: "pad", standardMapping: STANDARD_MAPPING};
}

function pressDPadRight(): InputEvent {
    return {type: "gamepadButton", pad: PAD_0, button: GamepadButton.DPadRight, pressed: PRESSED, value: FULL_PRESS};
}

function rightStick(value: number): InputEvent {
    return {type: "gamepadAxis", pad: PAD_0, axis: GamepadAxis.RightX, value};
}

function keyDown(key: Key): InputEvent {
    return {type: "keyDown", key, repeat: NOT_REPEATED, ...NO_MODIFIERS};
}

describe("actionStepWithoutKeyDown", () => {
    test("a pad button press is true on its first frame and false while held, past the repeat delay too", () => {
        const steps = new StepWorld();
        expect(steps.tick(connected(), pressDPadRight())).toBe(true);
        expect(steps.tick()).toBe(false);
        expect(steps.tickFor(DEFAULT_STICK_REPEAT_DELAY_MS)).toBe(false);
        expect(steps.tickFor(DEFAULT_STICK_REPEAT_INTERVAL_MS)).toBe(false);
    });

    test("a key press that delivers a keyDown is false", () => {
        const steps = new StepWorld();
        expect(steps.tick(keyDown(Key.D))).toBe(false);
        expect(steps.input.actionPressed(steps.actions.step)).toBe(true);
    });

    test("a stick held past its threshold is true on crossing, for one frame at the repeat delay, then again each interval", () => {
        const steps = new StepWorld();
        expect(steps.tick(connected(), rightStick(STICK_PAST_THRESHOLD))).toBe(true);
        expect(steps.tick()).toBe(false);
        expect(steps.tickFor(DEFAULT_STICK_REPEAT_DELAY_MS)).toBe(true);
        expect(steps.input.actionPressed(steps.actions.step)).toBe(false);
        expect(steps.tick()).toBe(false);
        expect(steps.tickFor(DEFAULT_STICK_REPEAT_INTERVAL_MS)).toBe(true);
    });

    test("an action that is not pressed is false", () => {
        const steps = new StepWorld();
        expect(steps.tick(keyDown(Key.A))).toBe(false);
        expect(steps.tick(connected())).toBe(false);
    });

    test("a world without the gamepad systems has no stick repeats and still answers key presses", () => {
        const steps = new StepWorld(WITHOUT_GAMEPAD_SYSTEMS);
        expect(steps.tick(keyDown(Key.D))).toBe(false);
        expect(steps.world.resources.tryGet(GamepadStickRepeats)).toBeUndefined();
        expect(steps.tick()).toBe(false);
    });
});
