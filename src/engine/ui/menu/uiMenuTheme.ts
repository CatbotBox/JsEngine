import {Resource} from "../../core";
import {TextColor} from "../../rendering/textColor";
import type {UiBorderStyle} from "../layout/flexStyle";
import {UiThemeWatch} from "../uiThemeWatch";

export const UI_MENU_THEME_RESOURCE_NAME = "UiMenuTheme";
export const DEFAULT_MENU_CHECK_GLYPH = "✓";
export const DEFAULT_MENU_SUBMENU_GLYPH = "▸";
export const DEFAULT_MENU_SEPARATOR_GLYPH = "─";
export const DEFAULT_MENU_PADDING_X = 1;
export const DEFAULT_MENU_POPUP_PADDING = 0;
export const DEFAULT_MENU_ROW_CORNER_RADIUS = 0;
export const DEFAULT_MENU_ROW_PADDING_Y = 0;
export const DEFAULT_MENU_SEPARATOR_ROWS = 1;
export const DEFAULT_MENU_SEPARATOR_LINE_ROWS = 0;
export const DEFAULT_MENU_TITLE_PADDING_Y = 0;
export const DEFAULT_MENU_POPUP_MIN_WIDTH = 0;
export const MENU_SHORTCUT_GAP_COLUMNS = 2;

export type UiMenuCheckIndent = "menu" | "row";

export const UI_MENU_CHECK_INDENTS: Readonly<Record<UiMenuCheckIndent, UiMenuCheckIndent>> = {menu: "menu", row: "row"};

export type UiMenuShortcutLayout = "column" | "row";

export const UI_MENU_SHORTCUT_LAYOUTS: Readonly<Record<UiMenuShortcutLayout, UiMenuShortcutLayout>> = {column: "column", row: "row"};

export class UiMenuTheme extends Resource {
    public background: TextColor = TextColor.BLACK;
    public border: UiBorderStyle = "single";
    public borderColor: TextColor = TextColor.DEFAULT;
    public cornerRadius = 0;
    public foreground: TextColor = TextColor.DEFAULT;
    public highlightBackground: TextColor = TextColor.BLUE;
    public highlightForeground: TextColor = TextColor.BRIGHT_WHITE;
    public disabledForeground: TextColor = TextColor.BRIGHT_BLACK;
    public shortcutForeground: TextColor = TextColor.DEFAULT;
    public separatorColor: TextColor = TextColor.BRIGHT_BLACK;
    public checkGlyph = DEFAULT_MENU_CHECK_GLYPH;
    public checkIndent: UiMenuCheckIndent = UI_MENU_CHECK_INDENTS.menu;
    public shortcutLayout: UiMenuShortcutLayout = UI_MENU_SHORTCUT_LAYOUTS.column;
    public shortcutGap = MENU_SHORTCUT_GAP_COLUMNS;
    public submenuGlyph = DEFAULT_MENU_SUBMENU_GLYPH;
    public separatorGlyph = DEFAULT_MENU_SEPARATOR_GLYPH;
    public paddingX = DEFAULT_MENU_PADDING_X;
    public popupPaddingX = DEFAULT_MENU_POPUP_PADDING;
    public popupPaddingY = DEFAULT_MENU_POPUP_PADDING;
    public popupMinWidth = DEFAULT_MENU_POPUP_MIN_WIDTH;
    public rowCornerRadius = DEFAULT_MENU_ROW_CORNER_RADIUS;
    public rowPaddingY = DEFAULT_MENU_ROW_PADDING_Y;
    public separatorRows = DEFAULT_MENU_SEPARATOR_ROWS;
    public separatorLineRows = DEFAULT_MENU_SEPARATOR_LINE_ROWS;
    public titleForeground: TextColor = TextColor.DEFAULT;
    public titleHoveredBackground: TextColor = TextColor.BRIGHT_BLACK;
    public titlePaddingX = DEFAULT_MENU_PADDING_X;
    public titlePaddingY = DEFAULT_MENU_TITLE_PADDING_Y;
}

let builtInMenuTheme: UiMenuTheme | undefined;

export function builtInUiMenuTheme(): Readonly<UiMenuTheme> {
    return builtInMenuTheme ??= new UiMenuTheme();
}

export class UiMenuThemeWatch extends UiThemeWatch<UiMenuTheme> {
    public constructor() {
        super(builtInUiMenuTheme());
    }
}
