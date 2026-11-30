import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core/world";
import {createSystems} from "../core/createSystems";
import {actionPressedWithoutKeyDown} from "./actionPressedWithoutKeyDown";
import {GamepadButton} from "./gamepadButton";
import {GAMEPAD_SYSTEMS} from "./gamepadSystems";
import {Input} from "./input";
import {inputMapOf, resolveInputActions} from "./inputMap";
import type {ResolvedInputActions} from "./inputMap";
import {Key} from "./key";
import {NO_MODIFIERS} from "./inputEvent";
import type {InputEvent} from "./inputEvent";

const PAD_0 = 0;
const PRESSED = true;
const FULL_PRESS = 1;
const STANDARD_MAPPING = true;
const NOT_REPEATED = false;
const ACTIONS = {step: "step", other: "other"} as const;

class StepWorld {
    public readonly world = new World({platform: new MemoryPlatform()});
    public readonly input: Input;
    public readonly actions: ResolvedInputActions<typeof ACTIONS>;

    public constructor() {
        this.world.resources.insert(inputMapOf({
            step: {keys: [Key.D], gamepadButtons: [GamepadButton.DPadRight]},
            other: {keys: [Key.A]},
        }));
        createSystems(this.world, GAMEPAD_SYSTEMS);
        this.actions = resolveInputActions(this.world, ACTIONS);
        this.input = this.world.resources.get(Input);
    }

    public tick(...events: InputEvent[]): boolean {
        for (const event of events) this.input.enqueue(event);
        this.world.step();
        return actionPressedWithoutKeyDown(this.input, this.actions.step);
    }
}

function connected(): InputEvent {
    return {type: "gamepadConnected", pad: PAD_0, id: "pad", standardMapping: STANDARD_MAPPING};
}

function pressDPadRight(): InputEvent {
    return {type: "gamepadButton", pad: PAD_0, button: GamepadButton.DPadRight, pressed: PRESSED, value: FULL_PRESS};
}

function keyDown(key: Key): InputEvent {
    return {type: "keyDown", key, repeat: NOT_REPEATED, ...NO_MODIFIERS};
}

describe("actionPressedWithoutKeyDown", () => {
    test("a pad button press is true on its first frame and false while held", () => {
        const steps = new StepWorld();
        expect(steps.tick(connected(), pressDPadRight())).toBe(true);
        expect(steps.tick()).toBe(false);
        expect(steps.tick()).toBe(false);
    });

    test("a key press that delivers a keyDown is false", () => {
        const steps = new StepWorld();
        expect(steps.tick(keyDown(Key.D))).toBe(false);
        expect(steps.input.actionPressed(steps.actions.step)).toBe(true);
    });

    test("an action that is not pressed is false", () => {
        const steps = new StepWorld();
        expect(steps.tick(keyDown(Key.A))).toBe(false);
        expect(steps.tick(connected())).toBe(false);
    });
});
