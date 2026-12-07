import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import type {UiBorderStyle} from "../layout/flexStyle";
import {builtInLookTheme, UI_LOOKS, uiLookOf} from "../uiLook";
import type {UiLook, UiLookThemes} from "../uiLook";
import {UiThemeWatch} from "../uiThemeWatch";
import {uiWindowColors} from "../uiWindowColors";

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

export const UI_BUTTON_THEME_RESOURCE_NAME = "UiButtonTheme";

export class UiButtonTheme extends Resource {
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

const WINDOW_CORNER_RADIUS_UNITS = 0.5;
const WINDOW_PADDING_X_UNITS = 1;
const WINDOW_PADDING_Y_ROWS = 0.25;

const BUILT_IN_BUTTON_THEMES: UiLookThemes<UiButtonTheme> = {};

function windowButtonFields(): Partial<UiButtonTheme> {
    const colors = uiWindowColors();
    return {
        foreground: colors.text,
        disabledForeground: colors.disabledText,
        background: colors.raised,
        hoveredBackground: colors.hover,
        pressedBackground: colors.strongSelection,
        focusedBackground: colors.selection,
        disabledBackground: colors.raised,
        border: "none",
        borderColor: colors.line,
        hoveredBorderColor: colors.accent,
        pressedBorderColor: colors.accent,
        focusedBorderColor: colors.accent,
        disabledBorderColor: colors.line,
        cornerRadius: WINDOW_CORNER_RADIUS_UNITS,
        paddingX: WINDOW_PADDING_X_UNITS,
        paddingY: WINDOW_PADDING_Y_ROWS,
    };
}

export function builtInUiButtonTheme(look: UiLook = UI_LOOKS.terminal): Readonly<UiButtonTheme> {
    return builtInLookTheme(BUILT_IN_BUTTON_THEMES, look, UiButtonTheme, windowButtonFields);
}

export function buttonThemeOf(world: World): Readonly<UiButtonTheme> {
    return world.resources.tryGet(UiButtonTheme) ?? builtInUiButtonTheme(uiLookOf(world));
}

export class UiButtonThemeWatch extends UiThemeWatch<UiButtonTheme> {
    public constructor() {
        super(builtInUiButtonTheme());
    }
}
