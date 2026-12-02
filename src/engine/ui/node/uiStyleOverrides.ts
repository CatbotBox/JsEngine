import {TextColor} from "../../rendering/textColor";
import type {UiBorderStyle} from "../layout/flexStyle";
import {INHERIT_THEME_BORDER} from "../controls/uiButton";
import type {UiButtonBorder} from "../controls/uiButton";
import {NO_UI_STATE, UI_STATE_DISABLED} from "./uiState";

export function resolvedColor(override: TextColor, theme: TextColor): TextColor {
    return TextColor.isDefault(override) ? theme : override;
}

export function resolvedBorder(override: UiButtonBorder, theme: UiBorderStyle): UiBorderStyle {
    return override === INHERIT_THEME_BORDER ? theme : override;
}

export function resolvedUnits(override: number | undefined, theme: number): number {
    return override ?? theme;
}

export function drawsDisabled(disabled: boolean, stateBits: number): boolean {
    return disabled || (stateBits & UI_STATE_DISABLED) !== NO_UI_STATE;
}

export function disabledLookColor(color: TextColor, disabledColor: TextColor, disabled: boolean): TextColor {
    return disabled && !TextColor.isDefault(disabledColor) ? disabledColor : color;
}
