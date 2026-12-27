import type {Color} from "../../rendering/color";
import {TextColor} from "../../rendering/textColor";
import {DEFAULT_TEXT_BACKGROUND_RGB, DEFAULT_TEXT_FOREGROUND_RGB, resolveTextColorRgb} from "../../rendering/textColorPalette";
import type {UiBox} from "../node/uiBox";
import type {UiDrawPainter} from "../node/uiDrawList";
import type {UiPixelPaintTarget} from "../node/uiPixelPaintTarget";
import {SnappedUiRect} from "../node/uiSnapping";
import {hairlineColorOf} from "./boxPaintColors";
import type {UiBoxPaint, UiHairlineEdges} from "./uiBoxPaint";
import {
    placeUiBoxPaint,
    UI_BOX_PAINT_ALL_EDGES,
    UI_BOX_PAINT_BOTTOM_EDGE,
    UI_BOX_PAINT_LEFT_EDGE,
    UI_BOX_PAINT_NO_EDGES,
    UI_BOX_PAINT_NO_FILL,
    UI_BOX_PAINT_RIGHT_EDGE,
    UI_BOX_PAINT_TOP_EDGE,
} from "./uiBoxPaintPlacement";
import {UiBoxPaintRows} from "./uiBoxPaintRows";

const EDGE_BITS: Readonly<Record<UiHairlineEdges, number>> = {
    none: UI_BOX_PAINT_NO_EDGES, all: UI_BOX_PAINT_ALL_EDGES, top: UI_BOX_PAINT_TOP_EDGE, bottom: UI_BOX_PAINT_BOTTOM_EDGE, left: UI_BOX_PAINT_LEFT_EDGE, right: UI_BOX_PAINT_RIGHT_EDGE,
};
const OPAQUE = 1;
const MIN_HAIRLINE_PX = 1;
const SQUARE_CORNER_UNITS = 0;

function clampedOpacity(opacity: number): number {
    return Math.min(OPAQUE, Math.max(UI_BOX_PAINT_NO_FILL, opacity));
}

export class UiBoxPaintPainter implements UiDrawPainter<UiPixelPaintTarget> {
    private _fillRgb = DEFAULT_TEXT_BACKGROUND_RGB;
    private _fillOpacity = UI_BOX_PAINT_NO_FILL;
    private _lineRgb = DEFAULT_TEXT_FOREGROUND_RGB;
    private _edges = UI_BOX_PAINT_NO_EDGES;
    private _linePx = MIN_HAIRLINE_PX;
    private _radiusUnits = SQUARE_CORNER_UNITS;
    private _widthUnits = 0;
    private _heightUnits = 0;
    private _version = 0;
    private readonly _visible = new SnappedUiRect();
    private readonly _rows = new UiBoxPaintRows(this._visible);

    public get drawsAnything(): boolean {
        return this._fillOpacity > UI_BOX_PAINT_NO_FILL || this._edges !== UI_BOX_PAINT_NO_EDGES;
    }

    public get fillRgb(): Color {
        return this._fillRgb;
    }

    public get fillOpacity(): number {
        return this._fillOpacity;
    }

    public get lineRgb(): Color {
        return this._lineRgb;
    }

    public get edges(): number {
        return this._edges;
    }

    public get linePx(): number {
        return this._linePx;
    }

    public get radiusUnits(): number {
        return this._radiusUnits;
    }

    public get widthUnits(): number {
        return this._widthUnits;
    }

    public get heightUnits(): number {
        return this._heightUnits;
    }

    public contentVersion(): number {
        return this._version;
    }

    public configure(paint: Readonly<UiBoxPaint>, boxOrNone: Readonly<UiBox> | undefined, stateBits: number, widthUnits: number, heightUnits: number): this {
        const line = hairlineColorOf(paint, boxOrNone, stateBits);
        const fillOpacity = TextColor.isDefault(paint.fillColor) ? UI_BOX_PAINT_NO_FILL : clampedOpacity(paint.fillOpacity);
        const fillRgb = resolveTextColorRgb(paint.fillColor, DEFAULT_TEXT_BACKGROUND_RGB);
        const edges = TextColor.isDefault(line) ? UI_BOX_PAINT_NO_EDGES : EDGE_BITS[paint.hairlineEdges] ?? UI_BOX_PAINT_NO_EDGES;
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
        placeUiBoxPaint(this, area, this._rows.begin(target));
    }
}
