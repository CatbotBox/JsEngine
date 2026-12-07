import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {builtInLookTheme, UI_LOOKS, uiLookOf} from "../uiLook";
import type {UiLook, UiLookThemes} from "../uiLook";
import {uiWindowColors} from "../uiWindowColors";
import type {UiBorderStyle} from "../layout/flexStyle";

export const UI_TOAST_THEME_RESOURCE_NAME = "UiToastTheme";
export const DEFAULT_TOAST_DURATION_MS = 4000;
export const DEFAULT_TOAST_MAX_VISIBLE = 4;
export const DEFAULT_TOAST_MAX_WIDTH_UNITS = 48;
export const DEFAULT_TOAST_MAX_LINES = 4;
export const DEFAULT_TOAST_PADDING_X = 1;
export const DEFAULT_TOAST_MARGIN_X = 1;
export const DEFAULT_TOAST_MARGIN_Y = 1;
export const UI_TOAST_SORT_ORDER = 2_000_000;

export class UiToastTheme extends Resource {
    public background: TextColor = TextColor.BLACK;
    public foreground: TextColor = TextColor.DEFAULT;
    public border: UiBorderStyle = "single";
    public borderColor: TextColor = TextColor.DEFAULT;
    public paddingX = DEFAULT_TOAST_PADDING_X;
    public marginX = DEFAULT_TOAST_MARGIN_X;
    public marginY = DEFAULT_TOAST_MARGIN_Y;
    public gap = 0;
    public maxWidth = DEFAULT_TOAST_MAX_WIDTH_UNITS;
    public maxLines = DEFAULT_TOAST_MAX_LINES;
    public maxVisible = DEFAULT_TOAST_MAX_VISIBLE;
    public durationMs = DEFAULT_TOAST_DURATION_MS;
}

const BUILT_IN_TOAST_THEMES: UiLookThemes<UiToastTheme> = {};

function windowToastFields(): Partial<UiToastTheme> {
    const colors = uiWindowColors();
    return {background: colors.raised, foreground: colors.text, border: "none", borderColor: colors.line};
}

export function builtInUiToastTheme(look: UiLook = UI_LOOKS.terminal): Readonly<UiToastTheme> {
    return builtInLookTheme(BUILT_IN_TOAST_THEMES, look, UiToastTheme, windowToastFields);
}

export function toastThemeOf(world: World): Readonly<UiToastTheme> {
    return world.resources.tryGet(UiToastTheme) ?? builtInUiToastTheme(uiLookOf(world));
}
