import {TextColor} from "../rendering/textColor";
import {lineColumns} from "./text/textColumns";
import {INHERIT_THEME_LOOK} from "./uiToggle";
import type {UiToggle} from "./uiToggle";
import type {UiToggleLook, UiToggleStyle} from "./uiToggleStyle";

export interface UiToggleIndicator {
    readonly on: string;
    readonly off: string;
}

export const UI_TOGGLE_INDICATORS: Readonly<Record<UiToggleLook, UiToggleIndicator>> = {
    checkbox: {on: "[x]", off: "[ ]"},
    switch: {on: "( \u2588)", off: "(\u2588 )"},
};

export const TOGGLE_LABEL_GAP_COLUMNS = 1;
const NO_LABEL_GAP_COLUMNS = 0;

export function resolvedToggleLook(toggle: Readonly<UiToggle>, theme: Readonly<UiToggleStyle>): UiToggleLook {
    return toggle.look === INHERIT_THEME_LOOK ? theme.look : toggle.look;
}

export function toggleIndicatorText(look: UiToggleLook, on: boolean): string {
    const indicator = UI_TOGGLE_INDICATORS[look];
    return on ? indicator.on : indicator.off;
}

export function toggleLeadingColumns(look: UiToggleLook, label: string): number {
    const gap = label.length === 0 ? NO_LABEL_GAP_COLUMNS : TOGGLE_LABEL_GAP_COLUMNS;
    return lineColumns(UI_TOGGLE_INDICATORS[look].off) + gap;
}

export function toggleIndicatorColor(toggle: Readonly<UiToggle>, theme: Readonly<UiToggleStyle>, labelForeground: TextColor): TextColor {
    const override = toggle.on ? toggle.onColor : toggle.offColor;
    if (!TextColor.isDefault(override)) return override;
    const themed = toggle.on ? theme.onColor : theme.offColor;
    return TextColor.isDefault(themed) ? labelForeground : themed;
}
