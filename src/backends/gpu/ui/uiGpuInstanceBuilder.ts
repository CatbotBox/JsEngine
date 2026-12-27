import {Color} from "../../../engine/rendering/color";
import {CHANNEL_MAX} from "../../../engine/rendering/packedRgb";
import type {GlyphSource} from "../../../engine/rendering/text/glyphSource";
import {placeUiBoxPaint} from "../../../engine/ui/boxPaint/uiBoxPaintPlacement";
import {UiBoxPaintPainter} from "../../../engine/ui/boxPaint/uiBoxPaintPainter";
import {UiLinesPainter} from "../../../engine/ui/lines/uiLinesPainter";
import {UI_DRAW_FONT_TEXT, UI_DRAW_IMAGE, UI_DRAW_PAINTER, UI_DRAW_TEXT} from "../../../engine/ui/node/uiDrawList";
import type {UiDrawList, UiDrawPainter} from "../../../engine/ui/node/uiDrawList";
import {SnappedUiRect} from "../../../engine/ui/node/uiSnapping";
import type {UiGlyphSink} from "../../../engine/ui/text/textPainter";
import {commandUnitWidthPx, snapCommandClip, snapCommandRect, snapImageRect, unitHeightPxOf} from "../../pixels/uiCommandSnapping";
import {placeUiGlyphs} from "../../pixels/uiGlyphPlacement";
import {placeUiShape, SQUARE_CORNER_RADIUS_PX} from "../../pixels/uiShapePlacement";
import type {UiShapeSink} from "../../pixels/uiShapePlacement";
import {UiBoxPaintGpuEncoder} from "./uiBoxPaintGpuEncoder";
import {UI_GLYPH_BLANK, UI_GLYPH_NO_ROOM, UiGlyphAtlas} from "./uiGlyphAtlas";
import type {UiGlyphTable} from "./uiGlyphAtlas";
import {fitsUiGpuTexture, UiGpuBatches} from "./uiGpuBatches";
import type {UiGpuBatchTexture, UiGpuTextureSource} from "./uiGpuBatches";
import {UI_GPU_ALL_EDGES, UI_GPU_FILL, UI_GPU_NO_ALPHA, UI_GPU_ROUNDED_FILL, uiGpuAlphaOf, uiGpuColorOf, UiGpuInstances, uiGpuTextureSizeOf} from "./uiGpuInstances";
import type {UiGpuPainterEncoderList, UiGpuViewSink} from "./uiGpuPainterEncoders";
import {UiGpuPainterTextures} from "./uiGpuPainterTextures";
import {UiLinesGpuEncoder} from "./uiLinesGpuEncoder";

const NO_COLOR = 0;
const UNTINTED_OPAQUE = uiGpuColorOf(Color.WHITE, CHANNEL_MAX);
const NO_PAINTER_ENCODERS: UiGpuPainterEncoderList = {encoders: []};

export class UiGpuInstanceBuilder implements UiShapeSink, UiGlyphSink, UiGpuViewSink {
    public readonly instances = new UiGpuInstances();
    public readonly batches = new UiGpuBatches();
    public readonly painterTextures = new UiGpuPainterTextures();
    private readonly _drawnPainterCommands: number[] = [];
    private readonly _clip = new SnappedUiRect();
    private readonly _rect = new SnappedUiRect();
    private readonly _textureRect = new SnappedUiRect();
    private readonly _boxPaint = new UiBoxPaintGpuEncoder(this.instances, this._clip);
    private readonly _lines = new UiLinesGpuEncoder();
    private _glyphs: UiGlyphTable = new Map();
    private _glyphColor = NO_COLOR;
    private _atlasFull = false;

    public constructor(public readonly atlas: UiGlyphAtlas = new UiGlyphAtlas(), private readonly _encoders: UiGpuPainterEncoderList = NO_PAINTER_ENCODERS) {
    }

    public get drawnPainterCommands(): readonly number[] {
        return this._drawnPainterCommands;
    }

    public build(list: UiDrawList, widthPx: number, heightPx: number, pixelsPerScreenUnitX: number, cellGlyphs: GlyphSource): UiGpuInstances {
        this.buildOnce(list, widthPx, heightPx, pixelsPerScreenUnitX, cellGlyphs);
        if (!this._atlasFull) return this.instances;
        this.atlas.evictAll();
        this.buildOnce(list, widthPx, heightPx, pixelsPerScreenUnitX, cellGlyphs);
        return this.instances;
    }

    public fillShape(left: number, top: number, right: number, bottom: number, cornerRadiusPx: number, rgb: Color): void {
        if (!this._clip.overlaps(left, top, right, bottom)) return;
        const kind = cornerRadiusPx > SQUARE_CORNER_RADIUS_PX ? UI_GPU_ROUNDED_FILL : UI_GPU_FILL;
        this.instances.pushFill(kind, left, top, right, bottom, this._clip, uiGpuColorOf(rgb, CHANNEL_MAX), cornerRadiusPx);
    }

    public outlineShape(left: number, top: number, right: number, bottom: number, thicknessPx: number, outerRadiusPx: number, innerRadiusPx: number, rgb: Color): void {
        if (!this._clip.overlaps(left, top, right, bottom)) return;
        this.instances.pushOutline(UI_GPU_ALL_EDGES, left, top, right, bottom, this._clip, uiGpuColorOf(rgb, CHANNEL_MAX), thicknessPx, outerRadiusPx, innerRadiusPx);
    }

    public beginGlyphRun(glyphSet: object, sizeKey: number, rgb: Color): void {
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

    public placeViewTexture(texture: UiGpuBatchTexture, textureWidthPx: number, textureHeightPx: number, extent: SnappedUiRect, visible: SnappedUiRect): void {
        if (visible.isEmpty || extent.isEmpty || !fitsUiGpuTexture(textureWidthPx, textureHeightPx)) return;
        this.batches.bind(texture, this.instances.count);
        this.instances.pushWorldView(extent.left, extent.top, extent.right, extent.bottom, visible, uiGpuTextureSizeOf(textureWidthPx, textureHeightPx));
    }

    private buildOnce(list: UiDrawList, widthPx: number, heightPx: number, pixelsPerScreenUnitX: number, cellGlyphs: GlyphSource): void {
        this.instances.clear();
        this.batches.clear();
        this.painterTextures.beginBuild();
        this._drawnPainterCommands.length = 0;
        this._atlasFull = false;
        const kinds = list.kinds;
        for (let command = 0; command < list.count; command++) {
            const kind = kinds[command];
            const unitWidthPx = commandUnitWidthPx(list, command, pixelsPerScreenUnitX);
            const unitHeightPx = unitHeightPxOf(unitWidthPx);
            const clip = snapCommandClip(list, command, unitWidthPx, unitHeightPx, widthPx, heightPx, this._clip);
            if (clip.isEmpty) continue;
            if (kind === UI_DRAW_TEXT || kind === UI_DRAW_FONT_TEXT) placeUiGlyphs(list, command, unitWidthPx, unitHeightPx, clip, cellGlyphs, this);
            else if (kind === UI_DRAW_IMAGE) this.placeImage(list, command, unitWidthPx, unitHeightPx);
            else if (kind === UI_DRAW_PAINTER) this.placePainterOf(list, command, unitWidthPx, unitHeightPx, pixelsPerScreenUnitX);
            else placeUiShape(list, command, snapCommandRect(list, command, unitWidthPx, unitHeightPx, this._rect), unitWidthPx, unitHeightPx, this);
        }
    }

    private placeImage(list: UiDrawList, command: number, unitWidthPx: number, unitHeightPx: number): void {
        const image = list.images[command], alpha = uiGpuAlphaOf(list.opacities[command]);
        if (image === undefined || alpha === UI_GPU_NO_ALPHA || !fitsUiGpuTexture(image.sizeX, image.sizeY)) return;
        const rect = snapImageRect(list, command, unitWidthPx, unitHeightPx, this._rect);
        if (rect.isEmpty || !this._clip.overlaps(rect.left, rect.top, rect.right, rect.bottom)) return;
        this.pushTexture(image, rect, uiGpuColorOf(list.tints[command] as Color, alpha));
    }

    private placePainterOf(list: UiDrawList, command: number, unitWidthPx: number, unitHeightPx: number, pixelsPerScreenUnitX: number): void {
        this._drawnPainterCommands.push(command);
        this.placePainter(list.painters[command], snapCommandRect(list, command, unitWidthPx, unitHeightPx, this._rect), pixelsPerScreenUnitX);
    }

    private placePainter(painterOrNone: UiDrawPainter | undefined, area: SnappedUiRect, pixelsPerScreenUnitX: number): void {
        if (painterOrNone === undefined || this.placedByEncoder(painterOrNone, area)) return;
        if (!this._clip.overlaps(area.left, area.top, area.right, area.bottom)) return;
        if (painterOrNone instanceof UiBoxPaintPainter) {
            placeUiBoxPaint(painterOrNone, area, this._boxPaint);
            return;
        }
        if (painterOrNone instanceof UiLinesPainter) {
            painterOrNone.placeLines(this.instances, area, this._clip, this._clip, this._lines);
            return;
        }
        const texture = this.painterTextures.textureOf(painterOrNone, area, this._clip, pixelsPerScreenUnitX);
        if (texture === undefined || texture.blank) return;
        const left = area.left + texture.offsetXPx, top = area.top + texture.offsetYPx;
        this.pushTexture(texture, this._textureRect.set(left, top, left + texture.sizeX, top + texture.sizeY), UNTINTED_OPAQUE);
    }

    private placedByEncoder(painter: UiDrawPainter, area: SnappedUiRect): boolean {
        for (const encoder of this._encoders.encoders) if (encoder.place(painter, area, this._clip, this)) return true;
        return false;
    }

    private pushTexture(texture: UiGpuTextureSource, rect: SnappedUiRect, color: number): void {
        this.batches.bind(texture, this.instances.count);
        this.instances.pushImage(rect.left, rect.top, rect.right, rect.bottom, this._clip, color, uiGpuTextureSizeOf(texture.sizeX, texture.sizeY));
    }
}
