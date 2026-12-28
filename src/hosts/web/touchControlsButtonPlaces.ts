import {GamepadButton} from "../../engine/input/gamepadButton";
import type {TouchControlsLayoutButton, TouchControlsLayout} from "../../engine/input/touchControlsCommandDecoding";

const PAUSE_BUTTON = GamepadButton.Start;

export function isPauseButton({button}: TouchControlsLayoutButton): boolean {
    return button === PAUSE_BUTTON;
}

export function groupedButtonsOf({buttons}: TouchControlsLayout): readonly TouchControlsLayoutButton[] {
    return buttons.filter(button => !isPauseButton(button));
}

export function pauseButtonsOf({buttons}: TouchControlsLayout): readonly TouchControlsLayoutButton[] {
    return buttons.filter(isPauseButton);
}
