import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {builtInLookTheme, UI_LOOKS, uiLookOf} from "../uiLook";
import type {UiLook, UiLookThemes} from "../uiLook";
import {uiWindowColors} from "../uiWindowColors";
import type {UiBorderStyle} from "../layout/flexStyle";
import {UiThemeWatch} from "../uiThemeWatch";

export const UI_PICKER_THEME_RESOURCE_NAME = "UiPickerTheme";
export const DEFAULT_PICKER_VISIBLE_ROWS = 10;
export const DEFAULT_PICKER_MIN_WIDTH = 28;
export const DEFAULT_PICKER_MAX_WIDTH = 60;
export const DEFAULT_PICKER_EMPTY_TEXT = "No matches";
export const DEFAULT_PICKER_GROUP_SEPARATOR = ": ";
export const DEFAULT_PICKER_DETAIL_SEPARATOR = "  ";

const SEARCH_BACKGROUND_PALETTE_INDEX = 236;

export class UiPickerTheme extends Resource {
    public popupBackground: TextColor = TextColor.BLACK;
    public popupBorder: UiBorderStyle = "single";
    public popupBorderColor: TextColor = TextColor.DEFAULT;
    public searchBackground: TextColor = TextColor.palette(SEARCH_BACKGROUND_PALETTE_INDEX);
    public highlightBackground: TextColor = TextColor.BLUE;
    public highlightForeground: TextColor = TextColor.BRIGHT_WHITE;
    public emptyForeground: TextColor = TextColor.BRIGHT_BLACK;
    public disabledForeground: TextColor = TextColor.BRIGHT_BLACK;
    public emptyText = DEFAULT_PICKER_EMPTY_TEXT;
    public groupSeparator = DEFAULT_PICKER_GROUP_SEPARATOR;
    public detailSeparator = DEFAULT_PICKER_DETAIL_SEPARATOR;
    public minWidth = DEFAULT_PICKER_MIN_WIDTH;
    public maxWidth = DEFAULT_PICKER_MAX_WIDTH;
    public maxVisibleRows = DEFAULT_PICKER_VISIBLE_ROWS;
}

const BUILT_IN_PICKER_THEMES: UiLookThemes<UiPickerTheme> = {};

function windowPickerFields(): Partial<UiPickerTheme> {
    const colors = uiWindowColors();
    return {
        popupBackground: colors.raised,
        popupBorder: "none",
        popupBorderColor: colors.line,
        searchBackground: colors.field,
        highlightBackground: colors.strongSelection,
        highlightForeground: colors.text,
        emptyForeground: colors.muted,
        disabledForeground: colors.disabledText,
    };
}

export function builtInUiPickerTheme(look: UiLook = UI_LOOKS.terminal): Readonly<UiPickerTheme> {
    return builtInLookTheme(BUILT_IN_PICKER_THEMES, look, UiPickerTheme, windowPickerFields);
}

export function pickerThemeOf(world: World): Readonly<UiPickerTheme> {
    return world.resources.tryGet(UiPickerTheme) ?? builtInUiPickerTheme(uiLookOf(world));
}

export class UiPickerThemeWatch extends UiThemeWatch<UiPickerTheme> {
    public constructor() {
        super(builtInUiPickerTheme());
    }
}
