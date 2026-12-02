import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import type {UiBorderStyle} from "../layout/flexStyle";
import {UiThemeWatch} from "../uiThemeWatch";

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

let builtInButtonTheme: UiButtonTheme | undefined;

export function builtInUiButtonTheme(): Readonly<UiButtonTheme> {
    return builtInButtonTheme ??= new UiButtonTheme();
}

export function buttonThemeOf(world: World): Readonly<UiButtonTheme> {
    return world.resources.tryGet(UiButtonTheme) ?? builtInUiButtonTheme();
}

export class UiButtonThemeWatch extends UiThemeWatch<UiButtonTheme> {
    public constructor() {
        super(builtInUiButtonTheme());
    }
}
