import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {builtInLookTheme, UI_LOOKS, uiLookOf} from "../uiLook";
import type {UiLook, UiLookThemes} from "../uiLook";
import {uiWindowColors} from "../uiWindowColors";
import {UiThemeWatch} from "../uiThemeWatch";

export type UiListRowColorKey =
    | "rowForeground"
    | "rowBackground"
    | "hoveredRowBackground"
    | "selectedRowForeground"
    | "selectedRowBackground"
    | "focusedSelectedRowForeground"
    | "focusedSelectedRowBackground"
    | "cursorRowForeground"
    | "cursorRowBackground";

export const UI_LIST_THEME_RESOURCE_NAME = "UiListTheme";

export class UiListTheme extends Resource {
    public rowForeground: TextColor = TextColor.DEFAULT;
    public rowBackground: TextColor = TextColor.DEFAULT;
    public hoveredRowBackground: TextColor = TextColor.BRIGHT_BLACK;
    public selectedRowForeground: TextColor = TextColor.BRIGHT_WHITE;
    public selectedRowBackground: TextColor = TextColor.BRIGHT_BLACK;
    public focusedSelectedRowForeground: TextColor = TextColor.BRIGHT_WHITE;
    public focusedSelectedRowBackground: TextColor = TextColor.BLUE;
    public cursorRowForeground: TextColor = TextColor.BRIGHT_YELLOW;
    public cursorRowBackground: TextColor = TextColor.DEFAULT;
}

const BUILT_IN_LIST_THEMES: UiLookThemes<UiListTheme> = {};

function windowListFields(): Partial<UiListTheme> {
    const colors = uiWindowColors();
    return {
        rowForeground: colors.text,
        hoveredRowBackground: colors.hover,
        selectedRowForeground: colors.text,
        selectedRowBackground: colors.selection,
        focusedSelectedRowForeground: colors.text,
        focusedSelectedRowBackground: colors.strongSelection,
        cursorRowForeground: colors.accent,
    };
}

export function builtInUiListTheme(look: UiLook = UI_LOOKS.terminal): Readonly<UiListTheme> {
    return builtInLookTheme(BUILT_IN_LIST_THEMES, look, UiListTheme, windowListFields);
}

export function listThemeOf(world: World): Readonly<UiListTheme> {
    return world.resources.tryGet(UiListTheme) ?? builtInUiListTheme(uiLookOf(world));
}

export class UiListThemeWatch extends UiThemeWatch<UiListTheme> {
    public constructor() {
        super(builtInUiListTheme());
    }
}
