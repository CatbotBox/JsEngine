import type {UiDrawList} from "../node/uiDrawList";
import type {Color} from "../../rendering/color";
import type {SnappedUiRect} from "../node/uiSnapping";

export interface UiGlyphSink {
    beginGlyphRun(glyphSet: object, sizeKey: number, rgb: Color): void;
    placeGlyph(codePoint: number, mask: Uint8Array, maskWidthPx: number, maskHeightPx: number, leftPx: number, topPx: number): void;
}

export interface UiTextPainter {
    placeGlyphs(list: UiDrawList, command: number, unitWidthPx: number, unitHeightPx: number, clip: Readonly<SnappedUiRect>, rgb: Color, sink: UiGlyphSink): void;
}
