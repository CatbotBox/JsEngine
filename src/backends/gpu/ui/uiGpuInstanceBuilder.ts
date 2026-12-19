import {CHANNEL_MAX} from "../../../engine/rendering/packedRgb";
import type {GlyphSource} from "../../../engine/rendering/text/glyphSource";
import {UI_DRAW_BORDER, UI_DRAW_CARET, UI_DRAW_FILL, UI_DRAW_FONT_TEXT, UI_DRAW_TEXT} from "../../../engine/ui/node/uiDrawList";
import type {UiDrawList} from "../../../engine/ui/node/uiDrawList";
import {SnappedUiRect} from "../../../engine/ui/node/uiSnapping";
import type {UiGlyphSink} from "../../../engine/ui/text/textPainter";
import {commandKindsOf, includesCommandKind} from "../../pixels/uiCommandKindsDrawnElsewhere";
import {commandUnitWidthPx, snapCommandClip, snapCommandRect, unitHeightPxOf} from "../../pixels/uiCommandSnapping";
import {placeUiGlyphs} from "../../pixels/uiGlyphPlacement";
import {placeUiShape, SQUARE_CORNER_RADIUS_PX} from "../../pixels/uiShapePlacement";
import type {UiShapeSink} from "../../pixels/uiShapePlacement";
import {UI_GLYPH_BLANK, UI_GLYPH_NO_ROOM, UiGlyphAtlas} from "./uiGlyphAtlas";
import type {UiGlyphTable} from "./uiGlyphAtlas";
import {UI_GPU_ALL_EDGES, UI_GPU_FILL, UI_GPU_ROUNDED_FILL, uiGpuColorOf, UiGpuInstances} from "./uiGpuInstances";

const NO_COLOR = 0;

export class UiGpuInstanceBuilder implements UiShapeSink, UiGlyphSink {
    public readonly drawnCommandKinds = commandKindsOf([UI_DRAW_FILL, UI_DRAW_BORDER, UI_DRAW_CARET, UI_DRAW_TEXT, UI_DRAW_FONT_TEXT]);
    public readonly instances = new UiGpuInstances();
    private readonly _clip = new SnappedUiRect();
    private readonly _rect = new SnappedUiRect();
    private _glyphs: UiGlyphTable = new Map();
    private _glyphColor = NO_COLOR;
    private _atlasFull = false;

    public constructor(public readonly atlas: UiGlyphAtlas = new UiGlyphAtlas()) {
    }

    public build(list: UiDrawList, widthPx: number, heightPx: number, pixelsPerScreenUnitX: number, cellGlyphs: GlyphSource): UiGpuInstances {
        this.buildOnce(list, widthPx, heightPx, pixelsPerScreenUnitX, cellGlyphs);
        if (!this._atlasFull) return this.instances;
        this.atlas.evictAll();
        this.buildOnce(list, widthPx, heightPx, pixelsPerScreenUnitX, cellGlyphs);
        return this.instances;
    }

    public fillShape(left: number, top: number, right: number, bottom: number, cornerRadiusPx: number, rgb: number): void {
        if (!this._clip.overlaps(left, top, right, bottom)) return;
        const kind = cornerRadiusPx > SQUARE_CORNER_RADIUS_PX ? UI_GPU_ROUNDED_FILL : UI_GPU_FILL;
        this.instances.pushFill(kind, left, top, right, bottom, this._clip, uiGpuColorOf(rgb, CHANNEL_MAX), cornerRadiusPx);
    }

    public outlineShape(left: number, top: number, right: number, bottom: number, thicknessPx: number, outerRadiusPx: number, innerRadiusPx: number, rgb: number): void {
        if (!this._clip.overlaps(left, top, right, bottom)) return;
        this.instances.pushOutline(UI_GPU_ALL_EDGES, left, top, right, bottom, this._clip, uiGpuColorOf(rgb, CHANNEL_MAX), thicknessPx, outerRadiusPx, innerRadiusPx);
    }

    public beginGlyphRun(glyphSet: object, sizeKey: number, rgb: number): void {
        this._glyphs = this.atlas.tableOf(glyphSet, sizeKey);
        this._glyphColor = uiGpuColorOf(rgb, CHANNEL_MAX);
    }

    public placeGlyph(codePoint: number, mask: Uint8Array, maskWidthPx: number, maskHeightPx: number, leftPx: number, topPx: number): void {
        let origin = this._glyphs.get(codePoint);
        if (origin === undefined) origin = this.atlas.add(this._glyphs, codePoint, mask, maskWidthPx, maskHeightPx);
        if (origin === UI_GLYPH_BLANK) return;
        if (origin === UI_GLYPH_NO_ROOM) {
            this._atlasFull = true;
            return;
        }
        this.instances.pushGlyph(leftPx, topPx, leftPx + maskWidthPx, topPx + maskHeightPx, this._clip, this._glyphColor, origin);
    }

    private buildOnce(list: UiDrawList, widthPx: number, heightPx: number, pixelsPerScreenUnitX: number, cellGlyphs: GlyphSource): void {
        this.instances.clear();
        this._atlasFull = false;
        const kinds = list.kinds, drawnKinds = this.drawnCommandKinds;
        for (let command = 0; command < list.count; command++) {
            const kind = kinds[command];
            if (!includesCommandKind(drawnKinds, kind)) continue;
            const unitWidthPx = commandUnitWidthPx(list, command, pixelsPerScreenUnitX);
            const unitHeightPx = unitHeightPxOf(unitWidthPx);
            const clip = snapCommandClip(list, command, unitWidthPx, unitHeightPx, widthPx, heightPx, this._clip);
            if (clip.isEmpty) continue;
            if (kind === UI_DRAW_TEXT || kind === UI_DRAW_FONT_TEXT) placeUiGlyphs(list, command, unitWidthPx, unitHeightPx, clip, cellGlyphs, this);
            else placeUiShape(list, command, snapCommandRect(list, command, unitWidthPx, unitHeightPx, this._rect), unitWidthPx, unitHeightPx, this);
        }
    }
}
