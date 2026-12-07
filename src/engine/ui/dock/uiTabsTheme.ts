import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {builtInLookTheme, UI_LOOKS, uiLookOf} from "../uiLook";
import type {UiLook, UiLookThemes} from "../uiLook";
import {uiWindowColors} from "../uiWindowColors";
import {UiThemeWatch} from "../uiThemeWatch";

export const UI_TABS_THEME_RESOURCE_NAME = "UiTabsTheme";
export const DEFAULT_TAB_SEPARATOR_GLYPH = "│";
export const DEFAULT_TAB_CLOSE_GLYPH = "×";
export const DEFAULT_TAB_PADDING_X = 1;
export const DEFAULT_TAB_CLOSE_GAP = 1;
export const DEFAULT_TAB_UNDERLINE_ROWS = 0.125;
export const DEFAULT_TAB_PADDING_Y = 0;
export const DEFAULT_TAB_STRIP_PADDING_X = 0;

const ACTIVE_BACKGROUND_PALETTE_INDEX = 238;
const FOCUSED_STRIP_BACKGROUND_PALETTE_INDEX = 236;

export class UiTabsTheme extends Resource {
    public foreground: TextColor = TextColor.DEFAULT;
    public hoveredBackground: TextColor = TextColor.BRIGHT_BLACK;
    public activeForeground: TextColor = TextColor.BRIGHT_WHITE;
    public activeBackground: TextColor = TextColor.palette(ACTIVE_BACKGROUND_PALETTE_INDEX);
    public stripBackground: TextColor = TextColor.DEFAULT;
    public focusedStripBackground: TextColor = TextColor.palette(FOCUSED_STRIP_BACKGROUND_PALETTE_INDEX);
    public separatorGlyph = DEFAULT_TAB_SEPARATOR_GLYPH;
    public separatorColor: TextColor = TextColor.BRIGHT_BLACK;
    public closeGlyph = DEFAULT_TAB_CLOSE_GLYPH;
    public closeColor: TextColor = TextColor.DEFAULT;
    public activeUnderlineColor: TextColor = TextColor.DEFAULT;
    public activeUnderlineRows = DEFAULT_TAB_UNDERLINE_ROWS;
    public stripBorderColor: TextColor = TextColor.DEFAULT;
    public paddingX = DEFAULT_TAB_PADDING_X;
    public paddingY = DEFAULT_TAB_PADDING_Y;
    public stripPaddingX = DEFAULT_TAB_STRIP_PADDING_X;
    public closeGap = DEFAULT_TAB_CLOSE_GAP;
}

const NO_SEPARATOR_GLYPH = "";
const WINDOW_TAB_PADDING_Y_ROWS = 0.25;
const WINDOW_TAB_STRIP_PADDING_X_UNITS = 0.25;

const BUILT_IN_TABS_THEMES: UiLookThemes<UiTabsTheme> = {};

function windowTabsFields(): Partial<UiTabsTheme> {
    const colors = uiWindowColors();
    return {
        foreground: colors.muted,
        hoveredBackground: colors.hover,
        activeForeground: colors.text,
        activeBackground: TextColor.DEFAULT,
        stripBackground: colors.panel,
        focusedStripBackground: colors.panel,
        separatorGlyph: NO_SEPARATOR_GLYPH,
        separatorColor: colors.panel,
        closeColor: colors.muted,
        activeUnderlineColor: colors.accent,
        stripBorderColor: colors.line,
        paddingY: WINDOW_TAB_PADDING_Y_ROWS,
        stripPaddingX: WINDOW_TAB_STRIP_PADDING_X_UNITS,
    };
}

export function builtInUiTabsTheme(look: UiLook = UI_LOOKS.terminal): Readonly<UiTabsTheme> {
    return builtInLookTheme(BUILT_IN_TABS_THEMES, look, UiTabsTheme, windowTabsFields);
}

export function tabsThemeOf(world: World): Readonly<UiTabsTheme> {
    return world.resources.tryGet(UiTabsTheme) ?? builtInUiTabsTheme(uiLookOf(world));
}

export class UiTabsThemeWatch extends UiThemeWatch<UiTabsTheme> {
    public constructor() {
        super(builtInUiTabsTheme());
    }
}
