import {System} from "../../engine/core";
import {RenderCameraOverride} from "../../engine/rendering/renderCameraOverride";
import type {RedrawAwarePass} from "../../engine/rendering/frameRedraw";
import type {RenderPassKind} from "../../engine/rendering/renderPasses";
import type {GlyphSource} from "../../engine/rendering/text/glyphSource";
import {PixelFontGlyphSource} from "../../engine/rendering/text/pixelFontGlyphSource";
import {UI_DRAW_FONT_TEXT, UI_DRAW_IMAGE, UI_DRAW_PAINTER, UI_DRAW_TEXT, UiDrawList} from "../../engine/ui/node/uiDrawList";
import type {UiDrawPainter} from "../../engine/ui/node/uiDrawList";
import {UiDrawListSystem} from "../../engine/ui/node/uiDrawListSystem";
import {UiLayoutSystem} from "../../engine/ui/node/uiLayoutSystem";
import {UiDrawnFrame} from "../../engine/ui/node/uiDrawnFrame";
import {UiRect} from "../../engine/ui/node/uiRect";
import {SnappedUiRect} from "../../engine/ui/node/uiSnapping";
import type {PartialRedrawPass} from "./partialRedraw";
import type {PixelFrameArea} from "./pixelFrame";
import {FRONTMOST_DEPTH, PixelFramebuffer} from "./pixelFramebuffer";
import {PixelRenderSystemGroup} from "./pixelRenderSystemGroup";
import {SpritePixelPassSettings} from "./2d/spritePixelPassSettings";
import {commandUnitWidthPx, snapCommandClip, snapCommandRect, unitHeightPxOf} from "./uiCommandSnapping";
import {includesCommandKind, NO_COMMAND_KINDS, UiCommandKindsDrawnElsewhere} from "./uiCommandKindsDrawnElsewhere";
import {placeUiGlyphs, selectedUiGlyphSource} from "./uiGlyphPlacement";
import {UiPixelDrawnCommands} from "./uiPixelDrawnCommands";
import {UiPixelGlyphBlender} from "./uiPixelGlyphBlender";
import {UiPixelImages} from "./uiPixelImages";
import {UiPixelScaleSnappingSystem} from "./uiPixelScaleSnappingSystem";
import {UiPixelShapeRasterizer} from "./uiPixelShapeRasterizer";
import {placeUiShape} from "./uiShapePlacement";

const UI_DEPTH = FRONTMOST_DEPTH;
const NO_CLAIMS_VERSION = -1;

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
    private readonly _shapes = new UiPixelShapeRasterizer(this._clip);
    private readonly _glyphBlender = new UiPixelGlyphBlender(this._clip, UI_DEPTH);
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
        const claims = this.world.resources.tryGet(UiCommandKindsDrawnElsewhere);
        return [this.selectedGlyphSource(), list?.textMetrics.painter, this.spriteSettings(), claims?.kinds() ?? NO_COMMAND_KINDS, claims?.version ?? NO_CLAIMS_VERSION];
    }

    private drawnElsewhere(claims: UiCommandKindsDrawnElsewhere | undefined, kinds: number, kind: number, painterOrNone: UiDrawPainter | undefined): boolean {
        if (claims === undefined || !includesCommandKind(kinds, kind)) return false;
        return kind !== UI_DRAW_PAINTER || claims.claimsPainter(painterOrNone);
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
        this._glyphBlender.begin(framebuffer);
        const redraw = framebuffer.redrawArea;
        const kinds = list.kinds;
        const claims = this.world.resources.tryGet(UiCommandKindsDrawnElsewhere), drawnElsewhere = claims?.kinds() ?? NO_COMMAND_KINDS;
        this._images.beginFrame();
        for (let command = 0; command < list.count; command++) {
            const kind = kinds[command];
            if (this.drawnElsewhere(claims, drawnElsewhere, kind, list.painters[command])) continue;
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
                placeUiGlyphs(list, command, unitWidthPx, unitHeightPx, clip, this._glyphs, this._glyphBlender);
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
        return selectedUiGlyphSource(this.world, this._pixelFontGlyphs);
    }
}
