import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {builtInLookTheme, UI_LOOKS, uiLookOf} from "../uiLook";
import type {UiLook, UiLookThemes} from "../uiLook";
import {uiWindowColors} from "../uiWindowColors";
import type {UiBorderStyle} from "../layout/flexStyle";
import {UiThemeWatch} from "../uiThemeWatch";

export const DEFAULT_DROPDOWN_INDICATOR = "▾";
export const DEFAULT_DROPDOWN_VISIBLE_ROWS = 8;
export const DEFAULT_DROPDOWN_OPTION_PADDING_X = 1;

export const UI_DROPDOWN_THEME_RESOURCE_NAME = "UiDropdownTheme";

export class UiDropdownTheme extends Resource {
    public indicator = DEFAULT_DROPDOWN_INDICATOR;
    public indicatorColor: TextColor = TextColor.DEFAULT;
    public popupBackground: TextColor = TextColor.BLACK;
    public popupBorder: UiBorderStyle = "single";
    public popupBorderColor: TextColor = TextColor.DEFAULT;
    public optionForeground: TextColor = TextColor.DEFAULT;
    public highlightBackground: TextColor = TextColor.BLUE;
    public highlightForeground: TextColor = TextColor.BRIGHT_WHITE;
    public optionPaddingX = DEFAULT_DROPDOWN_OPTION_PADDING_X;
    public maxVisibleRows = DEFAULT_DROPDOWN_VISIBLE_ROWS;
    public disabledColor: TextColor = TextColor.BRIGHT_BLACK;
}

const BUILT_IN_DROPDOWN_THEMES: UiLookThemes<UiDropdownTheme> = {};

function windowDropdownFields(): Partial<UiDropdownTheme> {
    const colors = uiWindowColors();
    return {
        indicatorColor: colors.muted,
        popupBackground: colors.raised,
        popupBorder: "none",
        popupBorderColor: colors.line,
        optionForeground: colors.text,
        highlightBackground: colors.strongSelection,
        highlightForeground: colors.text,
        disabledColor: colors.disabledText,
    };
}

export function builtInUiDropdownTheme(look: UiLook = UI_LOOKS.terminal): Readonly<UiDropdownTheme> {
    return builtInLookTheme(BUILT_IN_DROPDOWN_THEMES, look, UiDropdownTheme, windowDropdownFields);
}

export function dropdownThemeOf(world: World): Readonly<UiDropdownTheme> {
    return world.resources.tryGet(UiDropdownTheme) ?? builtInUiDropdownTheme(uiLookOf(world));
}

export class UiDropdownThemeWatch extends UiThemeWatch<UiDropdownTheme> {
    public constructor() {
        super(builtInUiDropdownTheme());
    }
}
