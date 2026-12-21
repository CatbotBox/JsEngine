import {CHANNEL_MAX, WHITE_RGB} from "../../../engine/rendering/packedRgb";
import type {GlyphSource} from "../../../engine/rendering/text/glyphSource";
import {placeUiBoxPaint} from "../../../engine/ui/boxPaint/uiBoxPaintPlacement";
import {UiBoxPaintPainter} from "../../../engine/ui/boxPaint/uiBoxPaintPainter";
import {UiLinesPainter} from "../../../engine/ui/lines/uiLinesPainter";
import {
    UI_DRAW_BORDER,
    UI_DRAW_CARET,
    UI_DRAW_FILL,
    UI_DRAW_FONT_TEXT,
    UI_DRAW_IMAGE,
    UI_DRAW_PAINTER,
    UI_DRAW_TEXT,
} from "../../../engine/ui/node/uiDrawList";
import type {UiDrawList, UiDrawPainter} from "../../../engine/ui/node/uiDrawList";
import {SnappedUiRect} from "../../../engine/ui/node/uiSnapping";
import type {UiGlyphSink} from "../../../engine/ui/text/textPainter";
import {commandKindsOf, includesCommandKind} from "../../pixels/uiCommandKindsDrawnElsewhere";
import {commandUnitWidthPx, snapCommandClip, snapCommandRect, snapImageRect, unitHeightPxOf} from "../../pixels/uiCommandSnapping";
import {placeUiGlyphs} from "../../pixels/uiGlyphPlacement";
import {placeUiShape, SQUARE_CORNER_RADIUS_PX} from "../../pixels/uiShapePlacement";
import type {UiShapeSink} from "../../pixels/uiShapePlacement";
import {UiBoxPaintGpuEncoder} from "./uiBoxPaintGpuEncoder";
import {UI_GLYPH_BLANK, UI_GLYPH_NO_ROOM, UiGlyphAtlas} from "./uiGlyphAtlas";
import type {UiGlyphTable} from "./uiGlyphAtlas";
import {fitsUiGpuTexture, UiGpuBatches} from "./uiGpuBatches";
import type {UiGpuTextureSource} from "./uiGpuBatches";
import {UI_GPU_ALL_EDGES, UI_GPU_FILL, UI_GPU_NO_ALPHA, UI_GPU_ROUNDED_FILL, uiGpuAlphaOf, uiGpuColorOf, UiGpuInstances, uiGpuTextureSizeOf} from "./uiGpuInstances";
import {UiGpuPainterTextures} from "./uiGpuPainterTextures";
import {UiLinesGpuEncoder} from "./uiLinesGpuEncoder";
import {placeGpuWorldView, UiWorldViewGpuEncoder} from "./uiWorldViewGpuEncoder";
import type {UiGpuWorldViewPlacement} from "./uiWorldViewGpuEncoder";

const NO_COLOR = 0;
const UNTINTED_OPAQUE = uiGpuColorOf(WHITE_RGB, CHANNEL_MAX);

export type UiGpuPainterCheck = (painterOrNone: UiDrawPainter | undefined) => boolean;

export class UiGpuInstanceBuilder implements UiShapeSink, UiGlyphSink {
    public readonly drawnCommandKinds = commandKindsOf([UI_DRAW_FILL, UI_DRAW_BORDER, UI_DRAW_CARET, UI_DRAW_TEXT, UI_DRAW_FONT_TEXT, UI_DRAW_IMAGE, UI_DRAW_PAINTER]);
    public readonly instances = new UiGpuInstances();
    public readonly batches = new UiGpuBatches();
    public readonly painterTextures = new UiGpuPainterTextures();
    private readonly _drawnPainterCommands: number[] = [];
    private readonly _clip = new SnappedUiRect();
    private readonly _rect = new SnappedUiRect();
    private readonly _textureRect = new SnappedUiRect();
    private readonly _boxPaint = new UiBoxPaintGpuEncoder(this.instances, this._clip);
    private readonly _lines = new UiLinesGpuEncoder();
    private readonly _worldViews = new UiWorldViewGpuEncoder(this.instances, this.batches);
    private _glyphs: UiGlyphTable = new Map();
    private _glyphColor = NO_COLOR;
    private _atlasFull = false;

    public constructor(
        public readonly atlas: UiGlyphAtlas = new UiGlyphAtlas(),
        private readonly _placeWorldView: UiGpuWorldViewPlacement = placeGpuWorldView,
        private readonly _leftOnCpuOrNone?: UiGpuPainterCheck,
    ) {
    }

    public get drawnPainterCommands(): readonly number[] {
        return this._drawnPainterCommands;
    }

    public drawsPainter(painterOrNone: UiDrawPainter | undefined): boolean {
        return this._leftOnCpuOrNone?.(painterOrNone) !== true;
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
        this.batches.clear();
        this.painterTextures.beginBuild();
        this._drawnPainterCommands.length = 0;
        this._atlasFull = false;
        const kinds = list.kinds, drawnKinds = this.drawnCommandKinds;
        for (let command = 0; command < list.count; command++) {
            const kind = kinds[command];
            if (!includesCommandKind(drawnKinds, kind) || (kind === UI_DRAW_PAINTER && !this.drawsPainter(list.painters[command]))) continue;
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
        this.pushTexture(image, rect, uiGpuColorOf(list.tints[command], alpha));
    }

    private placePainterOf(list: UiDrawList, command: number, unitWidthPx: number, unitHeightPx: number, pixelsPerScreenUnitX: number): void {
        this._drawnPainterCommands.push(command);
        this.placePainter(list.painters[command], snapCommandRect(list, command, unitWidthPx, unitHeightPx, this._rect), pixelsPerScreenUnitX);
    }

    private placePainter(painterOrNone: UiDrawPainter | undefined, area: SnappedUiRect, pixelsPerScreenUnitX: number): void {
        if (painterOrNone === undefined || this._placeWorldView(painterOrNone, area, this._clip, this._worldViews)) return;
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

    private pushTexture(texture: UiGpuTextureSource, rect: SnappedUiRect, color: number): void {
        this.batches.bind(texture, this.instances.count);
        this.instances.pushImage(rect.left, rect.top, rect.right, rect.bottom, this._clip, color, uiGpuTextureSizeOf(texture.sizeX, texture.sizeY));
    }
}
