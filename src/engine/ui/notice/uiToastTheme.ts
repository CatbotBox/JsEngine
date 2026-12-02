import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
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

let builtInToastTheme: UiToastTheme | undefined;

export function builtInUiToastTheme(): Readonly<UiToastTheme> {
    return builtInToastTheme ??= new UiToastTheme();
}

export function toastThemeOf(world: World): Readonly<UiToastTheme> {
    return world.resources.tryGet(UiToastTheme) ?? builtInUiToastTheme();
}
