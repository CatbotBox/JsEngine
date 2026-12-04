import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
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

let builtInSplitTheme: UiSplitTheme | undefined;

export function builtInUiSplitTheme(): Readonly<UiSplitTheme> {
    return builtInSplitTheme ??= new UiSplitTheme();
}

export function splitThemeOf(world: World): Readonly<UiSplitTheme> {
    return world.resources.tryGet(UiSplitTheme) ?? builtInUiSplitTheme();
}

export class UiSplitThemeWatch extends UiThemeWatch<UiSplitTheme> {
    public constructor() {
        super(builtInUiSplitTheme());
    }
}
