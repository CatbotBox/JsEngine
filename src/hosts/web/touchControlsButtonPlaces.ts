import {GamepadButton} from "../../engine/input/gamepadButton";
import type {TouchControlsLayoutButton, TouchControlsLayout} from "../../engine/input/touchControlsCommandDecoding";

const PAUSE_BUTTON = GamepadButton.Start;
const MAIN_BUTTON = GamepadButton.South;

export function isPauseButton({button}: TouchControlsLayoutButton): boolean {
    return button === PAUSE_BUTTON;
}

export function isMainButton(button: GamepadButton, {rightStick}: TouchControlsLayout): boolean {
    return button === MAIN_BUTTON && !rightStick;
}

export function groupedButtonsOf({buttons}: TouchControlsLayout): readonly TouchControlsLayoutButton[] {
    return buttons.filter(button => !isPauseButton(button));
}

export function pauseButtonsOf({buttons}: TouchControlsLayout): readonly TouchControlsLayoutButton[] {
    return buttons.filter(isPauseButton);
}
