import {UI_PIXEL_DEPTH} from "../node/uiPixelPaintTarget";
import type {UiPixelPaintTarget} from "../node/uiPixelPaintTarget";
import type {Color} from "../../rendering/color";
import type {SnappedUiRect} from "../node/uiSnapping";
import {roundedRowInsetPx} from "./roundedRows";
import {UI_BOX_PAINT_BOTTOM_EDGE, UI_BOX_PAINT_LEFT_EDGE, UI_BOX_PAINT_NO_EDGES, UI_BOX_PAINT_RIGHT_EDGE, UI_BOX_PAINT_TOP_EDGE} from "./uiBoxPaintPlacement";
import type {UiBoxPaintSink} from "./uiBoxPaintPlacement";

const OPAQUE = 1;

export class UiBoxPaintRows implements UiBoxPaintSink {
    private _target: UiPixelPaintTarget | undefined;

    public constructor(private readonly _visible: SnappedUiRect) {
    }

    public begin(target: UiPixelPaintTarget): this {
        this._target = target;
        return this;
    }

    public fillBox(area: SnappedUiRect, radiusPx: number, rgb: Color, opacity: number): void {
        for (let y = this._visible.top; y < this._visible.bottom; y++) {
            const inset = roundedRowInsetPx(y, area.top, area.bottom, radiusPx);
            this.span(y, area.left + inset, area.right - inset, rgb, opacity);
        }
    }

    public outlineBox(area: SnappedUiRect, linePx: number, outerRadiusPx: number, innerRadiusPx: number, rgb: Color): void {
        const innerLeft = area.left + linePx, innerTop = area.top + linePx, innerRight = area.right - linePx, innerBottom = area.bottom - linePx;
        for (let y = this._visible.top; y < this._visible.bottom; y++) {
            const outer = roundedRowInsetPx(y, area.top, area.bottom, outerRadiusPx);
            if (y < innerTop || y >= innerBottom || innerLeft >= innerRight) {
                this.span(y, area.left + outer, area.right - outer, rgb, OPAQUE);
                continue;
            }
            const inner = roundedRowInsetPx(y, innerTop, innerBottom, innerRadiusPx);
            this.span(y, area.left + outer, innerLeft + inner, rgb, OPAQUE);
            this.span(y, innerRight - inner, area.right - outer, rgb, OPAQUE);
        }
    }

    public edgeLines(area: SnappedUiRect, edges: number, linePx: number, rgb: Color): void {
        for (let y = this._visible.top; y < this._visible.bottom; y++) {
            const onTop = (edges & UI_BOX_PAINT_TOP_EDGE) !== UI_BOX_PAINT_NO_EDGES && y < area.top + linePx;
            const onBottom = (edges & UI_BOX_PAINT_BOTTOM_EDGE) !== UI_BOX_PAINT_NO_EDGES && y >= area.bottom - linePx;
            if (onTop || onBottom) {
                this.span(y, area.left, area.right, rgb, OPAQUE);
                continue;
            }
            if ((edges & UI_BOX_PAINT_LEFT_EDGE) !== UI_BOX_PAINT_NO_EDGES) this.span(y, area.left, area.left + linePx, rgb, OPAQUE);
            if ((edges & UI_BOX_PAINT_RIGHT_EDGE) !== UI_BOX_PAINT_NO_EDGES) this.span(y, area.right - linePx, area.right, rgb, OPAQUE);
        }
    }

    private span(y: number, left: number, right: number, rgb: Color, alpha: number): void {
        const target = this._target;
        if (target === undefined) return;
        const from = Math.max(left, this._visible.left), to = Math.min(right, this._visible.right), row = y * target.widthPx;
        for (let x = from; x < to; x++) target.blendRgb(row + x, UI_PIXEL_DEPTH, rgb, alpha);
    }
}
