import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {builtInLookTheme, UI_LOOKS, uiLookOf} from "../uiLook";
import type {UiLook, UiLookThemes} from "../uiLook";
import {uiWindowColors} from "../uiWindowColors";
import type {UiBorderStyle} from "../layout/flexStyle";

export const UI_DOCK_THEME_RESOURCE_NAME = "UiDockTheme";
export const DEFAULT_DOCK_ROOT_EDGE_BAND = 2;
export const DEFAULT_DOCK_PANEL_MINIMUM_WIDTH = 10;
export const DEFAULT_DOCK_PANEL_MINIMUM_HEIGHT = 3;

export class UiDockTheme extends Resource {
    public previewBorder: UiBorderStyle = "double";
    public previewColor: TextColor = TextColor.BRIGHT_CYAN;
    public previewBackground: TextColor = TextColor.DEFAULT;
    public rootEdgeBand = DEFAULT_DOCK_ROOT_EDGE_BAND;
    public minimumWidth = DEFAULT_DOCK_PANEL_MINIMUM_WIDTH;
    public minimumHeight = DEFAULT_DOCK_PANEL_MINIMUM_HEIGHT;
}

const BUILT_IN_DOCK_THEMES: UiLookThemes<UiDockTheme> = {};

function windowDockFields(): Partial<UiDockTheme> {
    const colors = uiWindowColors();
    return {previewBorder: "single", previewColor: colors.accent, previewBackground: colors.dropPreview};
}

export function builtInUiDockTheme(look: UiLook = UI_LOOKS.terminal): Readonly<UiDockTheme> {
    return builtInLookTheme(BUILT_IN_DOCK_THEMES, look, UiDockTheme, windowDockFields);
}

export function dockThemeOf(world: World): Readonly<UiDockTheme> {
    return world.resources.tryGet(UiDockTheme) ?? builtInUiDockTheme(uiLookOf(world));
}
