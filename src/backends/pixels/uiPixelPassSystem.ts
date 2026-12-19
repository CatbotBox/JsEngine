import {System} from "../../engine/core";
import {RenderCameraOverride} from "../../engine/rendering/renderCameraOverride";
import type {RedrawAwarePass} from "../../engine/rendering/frameRedraw";
import type {RenderPassKind} from "../../engine/rendering/renderPasses";
import {FULL_COVERAGE} from "../../engine/rendering/text/glyphSource";
import type {GlyphSource} from "../../engine/rendering/text/glyphSource";
import {HostGlyphSource} from "../../engine/rendering/text/hostGlyphSource";
import {PixelFontGlyphSource} from "../../engine/rendering/text/pixelFontGlyphSource";
import type {TextColor} from "../../engine/rendering/textColor";
import {DEFAULT_TEXT_FOREGROUND_RGB, resolveTextColorRgb} from "../../engine/rendering/textColorPalette";
import {glyphColumnsOf} from "../../engine/ui/text/textColumns";
import {UI_GLYPH_SOURCES, UiDisplaySettings} from "../../engine/ui/node/uiDisplaySettings";
import {
    UI_DRAW_FLOATS,
    UI_DRAW_FONT_TEXT,
    UI_DRAW_IMAGE,
    UI_DRAW_PAINTER,
    UI_DRAW_TEXT,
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
import {commandUnitWidthPx, snapCommandClip, snapCommandRect, unitHeightPxOf} from "./uiCommandSnapping";
import {includesCommandKind, NO_COMMAND_KINDS, UiCommandKindsDrawnElsewhere} from "./uiCommandKindsDrawnElsewhere";
import {UiPixelDrawnCommands} from "./uiPixelDrawnCommands";
import {UiPixelImages} from "./uiPixelImages";
import {UiPixelScaleSnappingSystem} from "./uiPixelScaleSnappingSystem";
import {UiPixelShapeRasterizer} from "./uiPixelShapeRasterizer";
import {placeUiShape} from "./uiShapePlacement";

const UI_DEPTH = FRONTMOST_DEPTH;
const NO_COVERAGE = 0;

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
    private readonly _shapes = new UiPixelShapeRasterizer(this._clip);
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
        return [this.selectedGlyphSource(), list?.textMetrics.painter, this.spriteSettings(), this.kindsDrawnElsewhere()];
    }

    private kindsDrawnElsewhere(): number {
        return this.world.resources.tryGet(UiCommandKindsDrawnElsewhere)?.kinds() ?? NO_COMMAND_KINDS;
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
        this._shapes.begin(framebuffer);
        const redraw = framebuffer.redrawArea;
        const kinds = list.kinds;
        const drawnElsewhere = this.kindsDrawnElsewhere();
        this._images.beginFrame();
        for (let command = 0; command < list.count; command++) {
            const kind = kinds[command];
            if (includesCommandKind(drawnElsewhere, kind)) continue;
            const unitWidthPx = commandUnitWidthPx(list, command, framebuffer.pixelsPerScreenUnitX);
            const unitHeightPx = unitHeightPxOf(unitWidthPx);
            const clip = snapCommandClip(list, command, unitWidthPx, unitHeightPx, framebuffer.widthPx, framebuffer.heightPx, this._clip);
            if (clip.isEmpty) continue;
            if (kind === UI_DRAW_PAINTER) this._drawn.rememberPainter(command, list.painters[command]);
            const shapeClip = this._shapeClip.set(clip.left, clip.top, clip.right, clip.bottom);
            if (clip.intersect(redraw).isEmpty) {
                if (kind === UI_DRAW_PAINTER) list.painters[command]?.stillShown?.(snapCommandRect(list, command, unitWidthPx, unitHeightPx, this._rect), shapeClip);
                continue;
            }
            if (kind === UI_DRAW_TEXT || kind === UI_DRAW_FONT_TEXT) {
                const rgb = resolveTextColorRgb(list.colors[command] as TextColor, DEFAULT_TEXT_FOREGROUND_RGB);
                const fontPainter = kind === UI_DRAW_FONT_TEXT ? list.textMetrics.painter : undefined;
                if (fontPainter === undefined) this.drawText(framebuffer, list, command, unitWidthPx, unitHeightPx, rgb);
                else fontPainter.paint(framebuffer, list, command, unitWidthPx, unitHeightPx, clip, rgb, UI_DEPTH);
                continue;
            }
            if (kind === UI_DRAW_IMAGE) {
                this._images.draw(framebuffer, this.spriteSettings(), list, command, unitWidthPx, unitHeightPx, clip);
                continue;
            }
            const rect = snapCommandRect(list, command, unitWidthPx, unitHeightPx, this._rect);
            if (kind === UI_DRAW_PAINTER) list.painters[command]?.paint(framebuffer, rect, clip, shapeClip);
            else placeUiShape(list, command, rect, unitWidthPx, unitHeightPx, this._shapes);
        }
    }

    private spriteSettings(): SpritePixelPassSettings | undefined {
        return this.world.resources.tryGet(SpritePixelPassSettings);
    }

    private selectedGlyphSource(): GlyphSource {
        const settings = this.world.resources.tryGet(UiDisplaySettings);
        if (settings?.glyphSource !== UI_GLYPH_SOURCES.host) return this._pixelFontGlyphs;
        return this.world.resources.tryGet(HostGlyphSource)?.source ?? this._pixelFontGlyphs;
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
