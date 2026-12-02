import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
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

let builtInDockTheme: UiDockTheme | undefined;

export function builtInUiDockTheme(): Readonly<UiDockTheme> {
    return builtInDockTheme ??= new UiDockTheme();
}

export function dockThemeOf(world: World): Readonly<UiDockTheme> {
    return world.resources.tryGet(UiDockTheme) ?? builtInUiDockTheme();
}
