import {TextColor} from "../rendering/textColor";
import type {UiBorderStyle} from "./layout/flexStyle";
import {INHERIT_THEME_BORDER} from "./uiButton";
import type {UiButtonBorder} from "./uiButton";

export function resolvedColor(override: TextColor, theme: TextColor): TextColor {
    return TextColor.isDefault(override) ? theme : override;
}

export function resolvedBorder(override: UiButtonBorder, theme: UiBorderStyle): UiBorderStyle {
    return override === INHERIT_THEME_BORDER ? theme : override;
}

export function resolvedUnits(override: number | undefined, theme: number): number {
    return override ?? theme;
}
