import {Component} from "../core";

export type UiGlyphSourceKind = "pixelFont" | "host";

export const UI_GLYPH_SOURCES: Readonly<Record<UiGlyphSourceKind, UiGlyphSourceKind>> = {pixelFont: "pixelFont", host: "host"};

export const DEFAULT_UI_SCALE = 1;

export class UiDisplaySettings extends Component {
    public scale = DEFAULT_UI_SCALE;
    public glyphSource: UiGlyphSourceKind = UI_GLYPH_SOURCES.pixelFont;
}
