import {TextColor} from "../rendering/textColor";
import type {UiBorderStyle} from "./layout/flexStyle";

export type UiButtonBoxColorKey =
    | "background"
    | "hoveredBackground"
    | "pressedBackground"
    | "focusedBackground"
    | "disabledBackground"
    | "borderColor"
    | "hoveredBorderColor"
    | "pressedBorderColor"
    | "focusedBorderColor"
    | "disabledBorderColor";

export type UiButtonUnitsKey = "cornerRadius" | "paddingX" | "paddingY";

export const UI_BUTTON_BOX_COLOR_KEYS: readonly UiButtonBoxColorKey[] = [
    "background",
    "hoveredBackground",
    "pressedBackground",
    "focusedBackground",
    "disabledBackground",
    "borderColor",
    "hoveredBorderColor",
    "pressedBorderColor",
    "focusedBorderColor",
    "disabledBorderColor",
];

export const UI_BUTTON_UNITS_KEYS: readonly UiButtonUnitsKey[] = ["cornerRadius", "paddingX", "paddingY"];

export class UiButtonStyle {
    public foreground: TextColor = TextColor.DEFAULT;
    public disabledForeground: TextColor = TextColor.BRIGHT_BLACK;
    public background: TextColor = TextColor.DEFAULT;
    public hoveredBackground: TextColor = TextColor.BRIGHT_BLACK;
    public pressedBackground: TextColor = TextColor.BLUE;
    public focusedBackground: TextColor = TextColor.MAGENTA;
    public disabledBackground: TextColor = TextColor.DEFAULT;
    public border: UiBorderStyle = "single";
    public borderColor: TextColor = TextColor.DEFAULT;
    public hoveredBorderColor: TextColor = TextColor.DEFAULT;
    public pressedBorderColor: TextColor = TextColor.DEFAULT;
    public focusedBorderColor: TextColor = TextColor.BRIGHT_WHITE;
    public disabledBorderColor: TextColor = TextColor.BRIGHT_BLACK;
    public cornerRadius = 0;
    public paddingX = 1;
    public paddingY = 0;
}

export function sameButtonStyle(a: Readonly<UiButtonStyle>, b: Readonly<UiButtonStyle>): boolean {
    if (a.foreground !== b.foreground || a.disabledForeground !== b.disabledForeground || a.border !== b.border) return false;
    for (const key of UI_BUTTON_BOX_COLOR_KEYS) {
        if (a[key] !== b[key]) return false;
    }
    for (const key of UI_BUTTON_UNITS_KEYS) {
        if (a[key] !== b[key]) return false;
    }
    return true;
}

export function copyButtonStyle(target: UiButtonStyle, source: Readonly<UiButtonStyle>): void {
    target.foreground = source.foreground;
    target.disabledForeground = source.disabledForeground;
    target.border = source.border;
    for (const key of UI_BUTTON_BOX_COLOR_KEYS) target[key] = source[key];
    for (const key of UI_BUTTON_UNITS_KEYS) target[key] = source[key];
}
