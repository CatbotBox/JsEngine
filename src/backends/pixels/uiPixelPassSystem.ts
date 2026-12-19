import {System} from "../../engine/core";
import {RenderCameraOverride} from "../../engine/rendering/renderCameraOverride";
import type {RedrawAwarePass} from "../../engine/rendering/frameRedraw";
import type {RenderPassKind} from "../../engine/rendering/renderPasses";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "../../engine/rendering/screenUnits";
import {FULL_COVERAGE} from "../../engine/rendering/text/glyphSource";
import type {GlyphSource} from "../../engine/rendering/text/glyphSource";
import {HostGlyphSource} from "../../engine/rendering/text/hostGlyphSource";
import {PixelFontGlyphSource} from "../../engine/rendering/text/pixelFontGlyphSource";
import type {TextColor} from "../../engine/rendering/textColor";
import {DEFAULT_TEXT_BACKGROUND_RGB, DEFAULT_TEXT_FOREGROUND_RGB, resolveTextColorRgb} from "../../engine/rendering/textColorPalette";
import {glyphColumnsOf} from "../../engine/ui/text/textColumns";
import {UI_GLYPH_SOURCES, UiDisplaySettings} from "../../engine/ui/node/uiDisplaySettings";
import {
    UI_BORDER_DOUBLE,
    UI_BORDER_NONE,
    UI_BORDER_THICK,
    UI_DRAW_BORDER,
    UI_DRAW_CARET,
    UI_DRAW_CLIP_BOTTOM,
    UI_DRAW_CLIP_LEFT,
    UI_DRAW_CLIP_RIGHT,
    UI_DRAW_CLIP_TOP,
    UI_DRAW_FILL,
    UI_DRAW_FLOATS,
    UI_DRAW_FONT_TEXT,
    UI_DRAW_HEIGHT,
    UI_DRAW_IMAGE,
    UI_DRAW_PAINTER,
    UI_DRAW_TEXT,
    UI_DRAW_WIDTH,
    UI_DRAW_X,
    UI_DRAW_Y,
    UiDrawList,
} from "../../engine/ui/node/uiDrawList";
import {UiDrawListSystem} from "../../engine/ui/node/uiDrawListSystem";
import {UiLayoutSystem} from "../../engine/ui/node/uiLayoutSystem";
import {UiDrawnFrame} from "../../engine/ui/node/uiDrawnFrame";
import {UiRect} from "../../engine/ui/node/uiRect";
import {SnappedUiRect, snappedUiEdge} from "../../engine/ui/node/uiSnapping";
import type {PartialRedrawPass} from "./partialRedraw";
import type {PixelFrameArea} from "./pixelFrame";
import {FRONTMOST_DEPTH, PixelFramebuffer} from "./pixelFramebuffer";
import {PixelRenderSystemGroup} from "./pixelRenderSystemGroup";
import {SpritePixelPassSettings} from "./2d/spritePixelPassSettings";
import {UiPixelDrawnCommands} from "./uiPixelDrawnCommands";
import {UiPixelImages} from "./uiPixelImages";
import {uiUnitWidthPx, UiPixelScaleSnappingSystem} from "./uiPixelScaleSnappingSystem";
import {HALF} from "../../engine/math/units";

const UI_DEPTH = FRONTMOST_DEPTH;
const UNIT_WIDTH_PX_PER_LINE_PX = 8;
const MIN_LINE_PX = 1;
const THICK_LINE_FACTOR = 2;
const DOUBLE_LINE_SPAN_FACTOR = 4;
const DOUBLE_LINE_SECOND_OFFSET_FACTOR = 3;
const NO_COVERAGE = 0;
const CARET_WIDTH_PX = 1;
const SQUARE_CORNER_RADIUS_PX = 0;
const NO_INSET_PX = 0;
const ROW_HEIGHT_PX = 1;

export function lineThicknessPx(unitWidthPx: number): number {
    return Math.max(MIN_LINE_PX, Math.round(unitWidthPx / UNIT_WIDTH_PX_PER_LINE_PX));
}

function centredOffsetPx(unitPx: number, spanPx: number): number {
    return Math.max(0, Math.floor((unitPx - spanPx) * HALF));
}

function clampedCornerRadiusPx(radiusPx: number, left: number, top: number, right: number, bottom: number): number {
    return Math.max(SQUARE_CORNER_RADIUS_PX, Math.min(radiusPx, (right - left) * HALF, (bottom - top) * HALF));
}

function roundedRowInsetPx(y: number, top: number, bottom: number, radiusPx: number): number {
    const rowCentre = y + HALF;
    const fromNearestEdge = Math.min(rowCentre - top, bottom - rowCentre);
    if (fromNearestEdge >= radiusPx) return NO_INSET_PX;
    const fromArcCentre = radiusPx - fromNearestEdge;
    return Math.max(NO_INSET_PX, Math.ceil(radiusPx - Math.sqrt(radiusPx * radiusPx - fromArcCentre * fromArcCentre) - HALF));
}

export class UiPixelPassSystem extends System implements RedrawAwarePass, PartialRedrawPass {
    public static readonly renderPass: RenderPassKind = "ui";

    private readonly _nodes = this.createEntityQuery([UiRect]);
    private readonly _images = new UiPixelImages();
    private readonly _pixelFontGlyphs = new PixelFontGlyphSource();
    private _glyphs: GlyphSource = this._pixelFontGlyphs;
    private readonly _clip = new SnappedUiRect();
    private readonly _shapeClip = new SnappedUiRect();
    private readonly _changed = new SnappedUiRect();
    private readonly _commands = new UiPixelDrawnCommands();
    private readonly _rect = new SnappedUiRect();
    private readonly _area = new SnappedUiRect();
    private readonly _drawn = new UiDrawnFrame();

    override systemGroup() {
        return PixelRenderSystemGroup;
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._nodes);
        this.world.ensureSystemExists(UiPixelScaleSnappingSystem);
        this.world.ensureSystemExists(UiLayoutSystem);
        this.world.ensureSystemExists(UiDrawListSystem);
    }

    public drawsSameAsLastFrame(): boolean {
        const list = this.world.resources.tryGet(UiDrawList);
        return this._drawn.drawsSame(list, this.drawsUi(), this.drawnContext(list));
    }

    public changedAreaSinceLastFrame(widthPx: number, heightPx: number, pixelsPerScreenUnitX: number): PixelFrameArea | undefined {
        const list = this.world.resources.tryGet(UiDrawList), drawsUi = this.drawsUi();
        if (list === undefined || !this._drawn.drawsInSameContext(list, drawsUi, this.drawnContext(list))) return undefined;
        return this._commands.changedArea(list, pixelsPerScreenUnitX, widthPx, heightPx, this._changed) ? this._changed : undefined;
    }

    private drawsUi(): boolean {
        return this.world.resources.tryGet(RenderCameraOverride)?.uiEnabled !== false;
    }

    private drawnContext(list: UiDrawList | undefined): readonly unknown[] {
        return [this.selectedGlyphSource(), list?.textMetrics.painter, this.spriteSettings()];
    }

    onUpdate() {
        const framebuffer = this.world.resources.tryGet(PixelFramebuffer);
        const list = this.world.resources.tryGet(UiDrawList);
        const drawsUi = this.drawsUi();
        this._drawn.remember(list, drawsUi, this.drawnContext(list));
        if (framebuffer === undefined || list === undefined || !drawsUi) {
            this._commands.forget();
            return;
        }
        this.drawList(framebuffer, list);
        this._commands.remember(list, framebuffer.pixelsPerScreenUnitX, framebuffer.widthPx, framebuffer.heightPx);
    }

    private drawList(framebuffer: PixelFramebuffer, list: UiDrawList): void {
        this._glyphs = this.selectedGlyphSource();
        const redraw = framebuffer.redrawArea;
        const kinds = list.kinds, slots = list.scaleSlots, geometry = list.geometry, scales = list.slotScales;
        this._images.beginFrame();
        for (let command = 0; command < list.count; command++) {
            const base = command * UI_DRAW_FLOATS;
            const unitWidthPx = uiUnitWidthPx(scales[slots[command]], framebuffer.pixelsPerScreenUnitX);
            const unitHeightPx = unitWidthPx * SCREEN_UNIT_HEIGHT_PER_WIDTH;
            const clip = this._clip.snapEdges(
                geometry[base + UI_DRAW_CLIP_LEFT], geometry[base + UI_DRAW_CLIP_TOP],
                geometry[base + UI_DRAW_CLIP_RIGHT], geometry[base + UI_DRAW_CLIP_BOTTOM], unitWidthPx, unitHeightPx,
            ).clampTo(framebuffer.widthPx, framebuffer.heightPx);
            if (clip.isEmpty) continue;
            const kind = kinds[command];
            if (kind === UI_DRAW_PAINTER) this._drawn.rememberPainter(command, list.painters[command]);
            const shapeClip = this._shapeClip.set(clip.left, clip.top, clip.right, clip.bottom);
            if (clip.intersect(redraw).isEmpty) {
                if (kind === UI_DRAW_PAINTER) list.painters[command]?.stillShown?.(this.snappedRectOf(list, command, unitWidthPx, unitHeightPx), shapeClip);
                continue;
            }
            const color = list.colors[command] as TextColor;
            if (kind === UI_DRAW_TEXT || kind === UI_DRAW_FONT_TEXT) {
                const rgb = resolveTextColorRgb(color, DEFAULT_TEXT_FOREGROUND_RGB);
                const fontPainter = kind === UI_DRAW_FONT_TEXT ? list.textMetrics.painter : undefined;
                if (fontPainter === undefined) this.drawText(framebuffer, list, command, unitWidthPx, unitHeightPx, rgb);
                else fontPainter.paint(framebuffer, list, command, unitWidthPx, unitHeightPx, clip, rgb, UI_DEPTH);
                continue;
            }
            if (kind === UI_DRAW_IMAGE) {
                this._images.draw(framebuffer, this.spriteSettings(), list, command, unitWidthPx, unitHeightPx, clip);
                continue;
            }
            const rect = this.snappedRectOf(list, command, unitWidthPx, unitHeightPx);
            if (kind === UI_DRAW_CARET) {
                this.fill(framebuffer, rect.left, rect.top, rect.left + CARET_WIDTH_PX, rect.bottom, resolveTextColorRgb(color, DEFAULT_TEXT_FOREGROUND_RGB));
            } else if (kind === UI_DRAW_FILL) {
                this.fillRounded(framebuffer, rect.left, rect.top, rect.right, rect.bottom, list.cornerRadii[command] * unitWidthPx, resolveTextColorRgb(color, DEFAULT_TEXT_BACKGROUND_RGB));
            } else if (kind === UI_DRAW_BORDER) {
                this.drawBorder(framebuffer, list.borders[command], unitWidthPx, unitHeightPx, list.cornerRadii[command] * unitWidthPx, resolveTextColorRgb(color, DEFAULT_TEXT_FOREGROUND_RGB));
            } else if (kind === UI_DRAW_PAINTER) {
                list.painters[command]?.paint(framebuffer, rect, clip, shapeClip);
            }
        }
    }

    private snappedRectOf(list: UiDrawList, command: number, unitWidthPx: number, unitHeightPx: number): SnappedUiRect {
        const base = command * UI_DRAW_FLOATS, geometry = list.geometry;
        return this._rect.snapRect(geometry[base + UI_DRAW_X], geometry[base + UI_DRAW_Y], geometry[base + UI_DRAW_WIDTH], geometry[base + UI_DRAW_HEIGHT], unitWidthPx, unitHeightPx);
    }

    private spriteSettings(): SpritePixelPassSettings | undefined {
        return this.world.resources.tryGet(SpritePixelPassSettings);
    }

    private selectedGlyphSource(): GlyphSource {
        const settings = this.world.resources.tryGet(UiDisplaySettings);
        if (settings?.glyphSource !== UI_GLYPH_SOURCES.host) return this._pixelFontGlyphs;
        return this.world.resources.tryGet(HostGlyphSource)?.source ?? this._pixelFontGlyphs;
    }

    private drawBorder(framebuffer: PixelFramebuffer, border: number, unitWidthPx: number, unitHeightPx: number, cornerRadiusPx: number, rgb: number): void {
        if (border === UI_BORDER_NONE || this._rect.isEmpty) return;
        const line = lineThicknessPx(unitWidthPx);
        if (border === UI_BORDER_DOUBLE) {
            const firstX = centredOffsetPx(unitWidthPx, DOUBLE_LINE_SPAN_FACTOR * line);
            const firstY = centredOffsetPx(unitHeightPx, DOUBLE_LINE_SPAN_FACTOR * line);
            const step = DOUBLE_LINE_SECOND_OFFSET_FACTOR * line;
            this.drawOutline(framebuffer, firstX, firstY, line, cornerRadiusPx, rgb);
            this.drawOutline(framebuffer, firstX + step, firstY + step, line, cornerRadiusPx, rgb);
            return;
        }
        const thickness = border === UI_BORDER_THICK ? THICK_LINE_FACTOR * line : line;
        this.drawOutline(framebuffer, centredOffsetPx(unitWidthPx, thickness), centredOffsetPx(unitHeightPx, thickness), thickness, cornerRadiusPx, rgb);
    }

    private drawOutline(framebuffer: PixelFramebuffer, insetX: number, insetY: number, thickness: number, cornerRadiusPx: number, rgb: number): void {
        const rect = this._rect;
        const left = rect.left + insetX, right = rect.right - insetX;
        const top = rect.top + insetY, bottom = rect.bottom - insetY;
        if (left >= right || top >= bottom) return;
        const outerRadiusPx = clampedCornerRadiusPx(cornerRadiusPx - insetX, left, top, right, bottom);
        if (outerRadiusPx > SQUARE_CORNER_RADIUS_PX) {
            this.drawRoundedOutline(framebuffer, left, top, right, bottom, thickness, outerRadiusPx, rgb);
            return;
        }
        this.fill(framebuffer, left, top, right, Math.min(bottom, top + thickness), rgb);
        this.fill(framebuffer, left, Math.max(top, bottom - thickness), right, bottom, rgb);
        this.fill(framebuffer, left, top, Math.min(right, left + thickness), bottom, rgb);
        this.fill(framebuffer, Math.max(left, right - thickness), top, right, bottom, rgb);
    }

    private drawRoundedOutline(framebuffer: PixelFramebuffer, left: number, top: number, right: number, bottom: number, thickness: number, outerRadiusPx: number, rgb: number): void {
        const innerLeft = left + thickness, innerTop = top + thickness, innerRight = right - thickness, innerBottom = bottom - thickness;
        const innerRadiusPx = clampedCornerRadiusPx(outerRadiusPx - thickness, innerLeft, innerTop, innerRight, innerBottom);
        for (let y = top; y < bottom; y++) {
            const outerInset = roundedRowInsetPx(y, top, bottom, outerRadiusPx);
            if (y < innerTop || y >= innerBottom || innerLeft >= innerRight) {
                this.fill(framebuffer, left + outerInset, y, right - outerInset, y + ROW_HEIGHT_PX, rgb);
                continue;
            }
            const innerInset = roundedRowInsetPx(y, innerTop, innerBottom, innerRadiusPx);
            this.fill(framebuffer, left + outerInset, y, innerLeft + innerInset, y + ROW_HEIGHT_PX, rgb);
            this.fill(framebuffer, innerRight - innerInset, y, right - outerInset, y + ROW_HEIGHT_PX, rgb);
        }
    }

    private fillRounded(framebuffer: PixelFramebuffer, left: number, top: number, right: number, bottom: number, cornerRadiusPx: number, rgb: number): void {
        const radiusPx = clampedCornerRadiusPx(cornerRadiusPx, left, top, right, bottom);
        if (radiusPx <= SQUARE_CORNER_RADIUS_PX) {
            this.fill(framebuffer, left, top, right, bottom, rgb);
            return;
        }
        for (let y = top; y < bottom; y++) {
            const inset = roundedRowInsetPx(y, top, bottom, radiusPx);
            this.fill(framebuffer, left + inset, y, right - inset, y + ROW_HEIGHT_PX, rgb);
        }
    }

    private fill(framebuffer: PixelFramebuffer, left: number, top: number, right: number, bottom: number, rgb: number): void {
        const area = this._area.set(left, top, right, bottom).intersect(this._clip);
        if (area.isEmpty) return;
        framebuffer.markDrawn(area.left, area.top, area.right, area.bottom);
        framebuffer.fillFrontmostRgb(area.left, area.top, area.right, area.bottom, rgb);
    }

    private drawText(framebuffer: PixelFramebuffer, list: UiDrawList, command: number, unitWidthPx: number, unitHeightPx: number, rgb: number): void {
        const base = command * UI_DRAW_FLOATS, geometry = list.geometry, glyphs = list.glyphs;
        const leftPx = snappedUiEdge(geometry[base + UI_DRAW_X], unitWidthPx);
        const topPx = snappedUiEdge(geometry[base + UI_DRAW_Y], unitHeightPx);
        const start = list.glyphStarts[command], end = start + list.glyphCounts[command];
        let column = 0;
        for (let glyph = start; glyph < end; glyph++) {
            const codePoint = glyphs[glyph];
            this.drawGlyph(framebuffer, codePoint, leftPx + column * unitWidthPx, topPx, unitWidthPx, unitHeightPx, rgb);
            column += glyphColumnsOf(codePoint);
        }
    }

    private drawGlyph(framebuffer: PixelFramebuffer, codePoint: number, boxLeftPx: number, boxTopPx: number, unitWidthPx: number, unitHeightPx: number, rgb: number): void {
        const area = this._area.set(boxLeftPx, boxTopPx, boxLeftPx + unitWidthPx, boxTopPx + unitHeightPx).intersect(this._clip);
        if (area.isEmpty) return;
        framebuffer.markDrawn(area.left, area.top, area.right, area.bottom);
        const coverage = this._glyphs.coverage(codePoint, unitWidthPx, unitHeightPx);
        const widthPx = framebuffer.widthPx;
        for (let y = area.top; y < area.bottom; y++) {
            const rowIndex = y * widthPx, maskRow = (y - boxTopPx) * unitWidthPx - boxLeftPx;
            for (let x = area.left; x < area.right; x++) {
                const covered = coverage[maskRow + x];
                if (covered !== NO_COVERAGE) framebuffer.blendRgb(rowIndex + x, UI_DEPTH, rgb, covered / FULL_COVERAGE);
            }
        }
    }
}
