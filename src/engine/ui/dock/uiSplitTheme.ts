import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {builtInLookTheme, UI_LOOKS, uiLookOf} from "../uiLook";
import type {UiLook, UiLookThemes} from "../uiLook";
import {uiWindowColors} from "../uiWindowColors";
import {UiThemeWatch} from "../uiThemeWatch";

export const UI_SPLIT_THEME_RESOURCE_NAME = "UiSplitTheme";
export const DEFAULT_SPLITTER_THICKNESS = 1;
export const DEFAULT_ROW_SPLITTER_GLYPH = "│";
export const DEFAULT_COLUMN_SPLITTER_GLYPH = "─";

export type UiSplitterLook = "line" | "bar";

export const UI_SPLITTER_LOOKS: Readonly<Record<UiSplitterLook, UiSplitterLook>> = {line: "line", bar: "bar"};

export class UiSplitTheme extends Resource {
    public thickness = DEFAULT_SPLITTER_THICKNESS;
    public look: UiSplitterLook = UI_SPLITTER_LOOKS.line;
    public color: TextColor = TextColor.BRIGHT_BLACK;
    public draggedColor: TextColor = TextColor.BRIGHT_CYAN;
    public rowGlyph = DEFAULT_ROW_SPLITTER_GLYPH;
    public columnGlyph = DEFAULT_COLUMN_SPLITTER_GLYPH;
}

const WINDOW_SPLITTER_THICKNESS_UNITS = 0.5;

const BUILT_IN_SPLIT_THEMES: UiLookThemes<UiSplitTheme> = {};

function windowSplitFields(): Partial<UiSplitTheme> {
    const colors = uiWindowColors();
    return {look: UI_SPLITTER_LOOKS.bar, thickness: WINDOW_SPLITTER_THICKNESS_UNITS, color: colors.line, draggedColor: colors.accent};
}

export function builtInUiSplitTheme(look: UiLook = UI_LOOKS.terminal): Readonly<UiSplitTheme> {
    return builtInLookTheme(BUILT_IN_SPLIT_THEMES, look, UiSplitTheme, windowSplitFields);
}

export function splitThemeOf(world: World): Readonly<UiSplitTheme> {
    return world.resources.tryGet(UiSplitTheme) ?? builtInUiSplitTheme(uiLookOf(world));
}

export class UiSplitThemeWatch extends UiThemeWatch<UiSplitTheme> {
    public constructor() {
        super(builtInUiSplitTheme());
    }
}
