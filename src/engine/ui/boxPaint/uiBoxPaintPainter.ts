import {TextColor} from "../../rendering/textColor";
import {DEFAULT_TEXT_BACKGROUND_RGB, DEFAULT_TEXT_FOREGROUND_RGB, resolveTextColorRgb} from "../../rendering/textColorPalette";
import type {UiBox} from "../node/uiBox";
import type {UiDrawPainter} from "../node/uiDrawList";
import {UI_PIXEL_DEPTH} from "../node/uiPixelPaintTarget";
import type {UiPixelPaintTarget} from "../node/uiPixelPaintTarget";
import {SnappedUiRect} from "../node/uiSnapping";
import {hairlineColorOf} from "./boxPaintColors";
import {clampedCornerPx, roundedRowInsetPx, unitWidthPxOf} from "./roundedRows";
import type {UiBoxPaint, UiHairlineEdges} from "./uiBoxPaint";

const NO_EDGES = 0;
const TOP_EDGE = 1;
const BOTTOM_EDGE = 2;
const LEFT_EDGE = 4;
const RIGHT_EDGE = 8;
const ALL_EDGES = TOP_EDGE | BOTTOM_EDGE | LEFT_EDGE | RIGHT_EDGE;
const EDGE_BITS: Readonly<Record<UiHairlineEdges, number>> = {none: NO_EDGES, all: ALL_EDGES, top: TOP_EDGE, bottom: BOTTOM_EDGE, left: LEFT_EDGE, right: RIGHT_EDGE};
const NO_FILL = 0;
const OPAQUE = 1;
const MIN_HAIRLINE_PX = 1;
const SQUARE_CORNER_UNITS = 0;

function clampedOpacity(opacity: number): number {
    return Math.min(OPAQUE, Math.max(NO_FILL, opacity));
}

export class UiBoxPaintPainter implements UiDrawPainter<UiPixelPaintTarget> {
    private _fillRgb = DEFAULT_TEXT_BACKGROUND_RGB;
    private _fillOpacity = NO_FILL;
    private _lineRgb = DEFAULT_TEXT_FOREGROUND_RGB;
    private _edges = NO_EDGES;
    private _linePx = MIN_HAIRLINE_PX;
    private _radiusUnits = SQUARE_CORNER_UNITS;
    private _widthUnits = 0;
    private _heightUnits = 0;
    private _version = 0;
    private readonly _visible = new SnappedUiRect();

    public get drawsAnything(): boolean {
        return this._fillOpacity > NO_FILL || this._edges !== NO_EDGES;
    }

    public contentVersion(): number {
        return this._version;
    }

    public configure(paint: Readonly<UiBoxPaint>, boxOrNone: Readonly<UiBox> | undefined, stateBits: number, widthUnits: number, heightUnits: number): this {
        const line = hairlineColorOf(paint, boxOrNone, stateBits);
        const fillOpacity = TextColor.isDefault(paint.fillColor) ? NO_FILL : clampedOpacity(paint.fillOpacity);
        const fillRgb = resolveTextColorRgb(paint.fillColor, DEFAULT_TEXT_BACKGROUND_RGB);
        const edges = TextColor.isDefault(line) ? NO_EDGES : EDGE_BITS[paint.hairlineEdges] ?? NO_EDGES;
        const lineRgb = resolveTextColorRgb(line, DEFAULT_TEXT_FOREGROUND_RGB);
        const linePx = Math.max(MIN_HAIRLINE_PX, Math.round(paint.hairlinePx) || MIN_HAIRLINE_PX);
        const radiusUnits = boxOrNone?.cornerRadius ?? SQUARE_CORNER_UNITS;
        if (fillOpacity === this._fillOpacity && fillRgb === this._fillRgb && edges === this._edges && lineRgb === this._lineRgb && linePx === this._linePx
            && radiusUnits === this._radiusUnits && widthUnits === this._widthUnits && heightUnits === this._heightUnits) return this;
        this._fillOpacity = fillOpacity;
        this._fillRgb = fillRgb;
        this._edges = edges;
        this._lineRgb = lineRgb;
        this._linePx = linePx;
        this._radiusUnits = radiusUnits;
        this._widthUnits = widthUnits;
        this._heightUnits = heightUnits;
        this._version++;
        return this;
    }

    public paint(target: UiPixelPaintTarget, area: SnappedUiRect, clip: SnappedUiRect): void {
        const visible = this._visible.set(area.left, area.top, area.right, area.bottom).intersect(clip);
        if (visible.isEmpty || !this.drawsAnything) return;
        target.markDrawn(visible.left, visible.top, visible.right, visible.bottom);
        const radiusPx = clampedCornerPx(this._radiusUnits * unitWidthPxOf(area, this._widthUnits, this._heightUnits), area.left, area.top, area.right, area.bottom);
        if (this._fillOpacity > NO_FILL) this.fill(target, area, radiusPx);
        if (this._edges === ALL_EDGES) this.outline(target, area, radiusPx);
        else if (this._edges !== NO_EDGES) this.edgeLines(target, area);
    }

    private fill(target: UiPixelPaintTarget, area: SnappedUiRect, radiusPx: number): void {
        for (let y = this._visible.top; y < this._visible.bottom; y++) {
            const inset = roundedRowInsetPx(y, area.top, area.bottom, radiusPx);
            this.span(target, y, area.left + inset, area.right - inset, this._fillRgb, this._fillOpacity);
        }
    }

    private outline(target: UiPixelPaintTarget, area: SnappedUiRect, radiusPx: number): void {
        const line = this._linePx, rgb = this._lineRgb;
        const innerLeft = area.left + line, innerTop = area.top + line, innerRight = area.right - line, innerBottom = area.bottom - line;
        const innerRadiusPx = clampedCornerPx(radiusPx - line, innerLeft, innerTop, innerRight, innerBottom);
        for (let y = this._visible.top; y < this._visible.bottom; y++) {
            const outer = roundedRowInsetPx(y, area.top, area.bottom, radiusPx);
            if (y < innerTop || y >= innerBottom || innerLeft >= innerRight) {
                this.span(target, y, area.left + outer, area.right - outer, rgb, OPAQUE);
                continue;
            }
            const inner = roundedRowInsetPx(y, innerTop, innerBottom, innerRadiusPx);
            this.span(target, y, area.left + outer, innerLeft + inner, rgb, OPAQUE);
            this.span(target, y, innerRight - inner, area.right - outer, rgb, OPAQUE);
        }
    }

    private edgeLines(target: UiPixelPaintTarget, area: SnappedUiRect): void {
        const line = this._linePx, rgb = this._lineRgb, edges = this._edges;
        for (let y = this._visible.top; y < this._visible.bottom; y++) {
            const onTop = (edges & TOP_EDGE) !== NO_EDGES && y < area.top + line;
            const onBottom = (edges & BOTTOM_EDGE) !== NO_EDGES && y >= area.bottom - line;
            if (onTop || onBottom) {
                this.span(target, y, area.left, area.right, rgb, OPAQUE);
                continue;
            }
            if ((edges & LEFT_EDGE) !== NO_EDGES) this.span(target, y, area.left, area.left + line, rgb, OPAQUE);
            if ((edges & RIGHT_EDGE) !== NO_EDGES) this.span(target, y, area.right - line, area.right, rgb, OPAQUE);
        }
    }

    private span(target: UiPixelPaintTarget, y: number, left: number, right: number, rgb: number, alpha: number): void {
        const from = Math.max(left, this._visible.left), to = Math.min(right, this._visible.right), row = y * target.widthPx;
        for (let x = from; x < to; x++) target.blendRgb(row + x, UI_PIXEL_DEPTH, rgb, alpha);
    }
}
