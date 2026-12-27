import type {UiDrawPainter} from "../../../engine/ui/node/uiDrawList";
import {SnappedUiRect} from "../../../engine/ui/node/uiSnapping";
import {RGBA_BYTES_PER_PIXEL} from "../../pixels/pixelFrame";
import {PixelFramebuffer} from "../../pixels/pixelFramebuffer";
import {Color} from "../../../engine/rendering/color";
import {TRANSPARENT_ALPHA} from "../../pixels/pixelPacking";
import type {UiGpuTextureSource} from "./uiGpuBatches";

export const UI_GPU_PAINTED_AREA_MAX_SIDE_PX = 2048;

const TRANSPARENT_RGB = Color.BLACK;
const ALPHA_BYTE = 3;
const NO_OFFSET_PX = 0;
const NO_SIZE_PX = 0;
const FIRST_VERSION = 0;
const FIRST_BUILD = 0;
const NEVER_BUILT = -1;
const NO_CONTENT_VERSION: number | undefined = undefined;

function paintsWholeArea(area: SnappedUiRect): boolean {
    return area.right - area.left <= UI_GPU_PAINTED_AREA_MAX_SIDE_PX && area.bottom - area.top <= UI_GPU_PAINTED_AREA_MAX_SIDE_PX;
}

function hasCoverage(rgba: Uint8Array): boolean {
    for (let index = ALPHA_BYTE; index < rgba.length; index += RGBA_BYTES_PER_PIXEL) if (rgba[index] !== TRANSPARENT_ALPHA) return true;
    return false;
}

export class UiGpuPainterTexture implements UiGpuTextureSource {
    public sizeX = NO_SIZE_PX;
    public sizeY = NO_SIZE_PX;
    public rgba = new Uint8Array(NO_SIZE_PX);
    public version = FIRST_VERSION;
    public offsetXPx = NO_OFFSET_PX;
    public offsetYPx = NO_OFFSET_PX;
    public blank = true;
    public builtIn = NEVER_BUILT;
    private _contentVersion = NO_CONTENT_VERSION;
    private _areaWidthPx = NO_SIZE_PX;
    private _areaHeightPx = NO_SIZE_PX;

    public shows(contentVersionOrNone: number | undefined, area: SnappedUiRect, region: SnappedUiRect): boolean {
        return contentVersionOrNone !== NO_CONTENT_VERSION && contentVersionOrNone === this._contentVersion
            && area.right - area.left === this._areaWidthPx && area.bottom - area.top === this._areaHeightPx
            && region.left - area.left === this.offsetXPx && region.top - area.top === this.offsetYPx
            && region.right - region.left === this.sizeX && region.bottom - region.top === this.sizeY;
    }

    public store(pixels: Uint8ClampedArray, contentVersionOrNone: number | undefined, area: SnappedUiRect, region: SnappedUiRect): void {
        if (this.rgba.length !== pixels.length) this.rgba = new Uint8Array(pixels.length);
        this.rgba.set(pixels);
        this.sizeX = region.right - region.left;
        this.sizeY = region.bottom - region.top;
        this.offsetXPx = region.left - area.left;
        this.offsetYPx = region.top - area.top;
        this.blank = !hasCoverage(this.rgba);
        this._contentVersion = contentVersionOrNone;
        this._areaWidthPx = area.right - area.left;
        this._areaHeightPx = area.bottom - area.top;
        this.version++;
    }
}

export class UiGpuPainterTextures {
    public repaints = 0;
    private _build = FIRST_BUILD;
    private readonly _textures = new WeakMap<UiDrawPainter, UiGpuPainterTexture[]>();
    private readonly _scratch = new PixelFramebuffer();
    private readonly _region = new SnappedUiRect();
    private readonly _shiftedArea = new SnappedUiRect();
    private readonly _shiftedClip = new SnappedUiRect();
    private readonly _shiftedShapeClip = new SnappedUiRect();

    public beginBuild(): void {
        this._build++;
    }

    public textureOf(painter: UiDrawPainter, area: SnappedUiRect, clip: SnappedUiRect, pixelsPerScreenUnitX: number): UiGpuPainterTexture | undefined {
        const region = this._region.set(area.left, area.top, area.right, area.bottom);
        if (!paintsWholeArea(area)) region.intersect(clip);
        if (region.isEmpty) return undefined;
        const texture = this.unbuiltTextureOf(painter);
        texture.builtIn = this._build;
        const contentVersion = painter.contentVersion?.();
        if (texture.shows(contentVersion, area, region)) {
            painter.stillShown?.(area, clip);
            return texture;
        }
        this.repaint(painter, texture, contentVersion, area, region, pixelsPerScreenUnitX);
        return texture;
    }

    private unbuiltTextureOf(painter: UiDrawPainter): UiGpuPainterTexture {
        let textures = this._textures.get(painter);
        if (textures === undefined) this._textures.set(painter, textures = []);
        for (const texture of textures) if (texture.builtIn !== this._build) return texture;
        const texture = new UiGpuPainterTexture();
        textures.push(texture);
        return texture;
    }

    private repaint(painter: UiDrawPainter, texture: UiGpuPainterTexture, contentVersionOrNone: number | undefined, area: SnappedUiRect, region: SnappedUiRect, pixelsPerScreenUnitX: number): void {
        const widthPx = region.right - region.left, heightPx = region.bottom - region.top, scratch = this._scratch;
        scratch.beginFrame({widthPx, heightPx}, TRANSPARENT_RGB, pixelsPerScreenUnitX, TRANSPARENT_ALPHA);
        const shiftedArea = this._shiftedArea.set(area.left - region.left, area.top - region.top, area.right - region.left, area.bottom - region.top);
        painter.paint(scratch, shiftedArea, this._shiftedClip.set(NO_OFFSET_PX, NO_OFFSET_PX, widthPx, heightPx), this._shiftedShapeClip.set(NO_OFFSET_PX, NO_OFFSET_PX, widthPx, heightPx));
        texture.store(scratch.toPixelFrame().rgba, contentVersionOrNone, area, region);
        this.repaints++;
    }
}
