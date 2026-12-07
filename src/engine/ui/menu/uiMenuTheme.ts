import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import type {UiBorderStyle} from "../layout/flexStyle";
import {builtInLookTheme, UI_LOOKS, uiLookOf} from "../uiLook";
import type {UiLook, UiLookThemes} from "../uiLook";
import {UiThemeWatch} from "../uiThemeWatch";
import {uiWindowColors} from "../uiWindowColors";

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

const NO_SEPARATOR_GLYPH = "";
const WINDOW_MENU_CORNER_RADIUS_UNITS = 0.5;
const WINDOW_MENU_ROW_CORNER_RADIUS_UNITS = 0.25;
const WINDOW_MENU_POPUP_PADDING_UNITS = 0.25;
const WINDOW_MENU_ROW_PADDING_Y_ROWS = 0.125;
const WINDOW_MENU_SEPARATOR_ROWS = 0.5;
const WINDOW_MENU_SEPARATOR_LINE_ROWS = 0.0625;

const BUILT_IN_MENU_THEMES: UiLookThemes<UiMenuTheme> = {};

function windowMenuFields(): Partial<UiMenuTheme> {
    const colors = uiWindowColors();
    return {
        background: colors.raised,
        border: "none",
        borderColor: colors.line,
        cornerRadius: WINDOW_MENU_CORNER_RADIUS_UNITS,
        foreground: colors.text,
        highlightBackground: colors.strongSelection,
        highlightForeground: colors.text,
        disabledForeground: colors.disabledText,
        shortcutForeground: colors.muted,
        separatorColor: colors.line,
        checkIndent: UI_MENU_CHECK_INDENTS.row,
        separatorGlyph: NO_SEPARATOR_GLYPH,
        popupPaddingX: WINDOW_MENU_POPUP_PADDING_UNITS,
        popupPaddingY: WINDOW_MENU_POPUP_PADDING_UNITS,
        rowCornerRadius: WINDOW_MENU_ROW_CORNER_RADIUS_UNITS,
        rowPaddingY: WINDOW_MENU_ROW_PADDING_Y_ROWS,
        separatorRows: WINDOW_MENU_SEPARATOR_ROWS,
        separatorLineRows: WINDOW_MENU_SEPARATOR_LINE_ROWS,
        titleForeground: colors.text,
        titleHoveredBackground: colors.hover,
    };
}

export function builtInUiMenuTheme(look: UiLook = UI_LOOKS.terminal): Readonly<UiMenuTheme> {
    return builtInLookTheme(BUILT_IN_MENU_THEMES, look, UiMenuTheme, windowMenuFields);
}

export function menuThemeOf(world: World): Readonly<UiMenuTheme> {
    return world.resources.tryGet(UiMenuTheme) ?? builtInUiMenuTheme(uiLookOf(world));
}

export class UiMenuThemeWatch extends UiThemeWatch<UiMenuTheme> {
    public constructor() {
        super(builtInUiMenuTheme());
    }
}
