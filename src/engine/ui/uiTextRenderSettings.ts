import {Component} from "../core";

export type UiGlyphSourceKind = "pixelFont" | "host";

export const UI_GLYPH_SOURCES: Readonly<Record<UiGlyphSourceKind, UiGlyphSourceKind>> = {pixelFont: "pixelFont", host: "host"};

export class UiTextRenderSettings extends Component {
    public glyphSource: UiGlyphSourceKind = UI_GLYPH_SOURCES.pixelFont;
}
