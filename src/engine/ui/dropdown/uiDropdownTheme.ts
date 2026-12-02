import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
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

let builtInDropdownTheme: UiDropdownTheme | undefined;

export function builtInUiDropdownTheme(): Readonly<UiDropdownTheme> {
    return builtInDropdownTheme ??= new UiDropdownTheme();
}

export function dropdownThemeOf(world: World): Readonly<UiDropdownTheme> {
    return world.resources.tryGet(UiDropdownTheme) ?? builtInUiDropdownTheme();
}

export class UiDropdownThemeWatch extends UiThemeWatch<UiDropdownTheme> {
    public constructor() {
        super(builtInUiDropdownTheme());
    }
}
