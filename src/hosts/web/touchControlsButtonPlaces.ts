import {GamepadButton} from "../../engine/input/gamepadButton";
import {TouchStickStyle} from "../../engine/input/touchControlsStickStyle";
import type {TouchControlsLayoutButton, TouchControlsLayout} from "../../engine/input/touchControlsCommandDecoding";

const PAUSE_BUTTON = GamepadButton.Start;
const MAIN_BUTTON = GamepadButton.South;

export function hasTrackLevers({leftStick, leftStickStyle}: TouchControlsLayout): boolean {
    return leftStick && leftStickStyle === TouchStickStyle.TrackLevers;
}

export function isPauseButton({button}: Pick<TouchControlsLayoutButton, "button">): boolean {
    return button === PAUSE_BUTTON;
}

export function isMainButton(button: GamepadButton, layout: TouchControlsLayout): boolean {
    return button === MAIN_BUTTON && (!layout.rightStick || hasTrackLevers(layout));
}

export function differsOnlyInButtonLabels(before: TouchControlsLayout, after: TouchControlsLayout): boolean {
    const withoutLabels = (layout: TouchControlsLayout): string => JSON.stringify({...layout, buttons: layout.buttons.map(({button}) => button)});
    return withoutLabels(before) === withoutLabels(after);
}

export function groupedButtonsOf({buttons}: TouchControlsLayout): readonly TouchControlsLayoutButton[] {
    return buttons.filter(button => !isPauseButton(button));
}

export function pauseButtonsOf({buttons}: TouchControlsLayout): readonly TouchControlsLayoutButton[] {
    return buttons.filter(isPauseButton);
}

export function mainButtonOf(buttons: readonly TouchControlsLayoutButton[], layout: TouchControlsLayout): TouchControlsLayoutButton | undefined {
    return buttons.find(({button}) => isMainButton(button, layout));
}
