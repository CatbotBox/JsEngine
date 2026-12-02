import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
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

let builtInListTheme: UiListTheme | undefined;

export function builtInUiListTheme(): Readonly<UiListTheme> {
    return builtInListTheme ??= new UiListTheme();
}

export function listThemeOf(world: World): Readonly<UiListTheme> {
    return world.resources.tryGet(UiListTheme) ?? builtInUiListTheme();
}

export class UiListThemeWatch extends UiThemeWatch<UiListTheme> {
    public constructor() {
        super(builtInUiListTheme());
    }
}
