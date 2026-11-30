import {ANY_PAD} from "./gamepads";
import type {Gamepads} from "./gamepads";
import type {GamepadSettings} from "./gamepadSettings";
import type {GamepadStickRepeats} from "./gamepadStickRepeats";
import type {Input, InputAction} from "./input";

const NO_PAD_VALUE = 0;
const PAD_HELD = true;

export function applyGamepadActions(input: Input, gamepads: Gamepads, stickRepeats: GamepadStickRepeats, settings: GamepadSettings, deltaMs: number): void {
    for (let index = 0; index < input.actionCount; index++) {
        const action = index as InputAction;
        let held = false;
        let heldByStick = false;
        let pressedThisFrame = false;
        let value = NO_PAD_VALUE;
        const buttons = input.actionGamepadButtons(action);
        for (let i = 0; i < buttons.length; i++) {
            if (gamepads.buttonHeld(ANY_PAD, buttons[i])) held = true;
            if (gamepads.buttonPressed(ANY_PAD, buttons[i])) pressedThisFrame = true;
            value = Math.max(value, gamepads.buttonValue(ANY_PAD, buttons[i]));
        }
        const axes = input.actionGamepadAxes(action);
        for (let i = 0; i < axes.length; i++) {
            const binding = axes[i];
            const directed = gamepads.directedAxis(ANY_PAD, binding.axis, binding.direction);
            if (directed > NO_PAD_VALUE && directed >= binding.threshold) heldByStick = true;
            value = Math.max(value, directed);
        }
        if (heldByStick) held = true;
        if (pressedThisFrame && !held) input.applyPadBindingState(action, PAD_HELD, value);
        input.applyPadBindingState(action, held, value);
        stickRepeats.advance(action, heldByStick, deltaMs, settings);
    }
}
