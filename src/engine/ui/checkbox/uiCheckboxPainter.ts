import {HALF} from "../../math/units";
import {TextColor} from "../../rendering/textColor";
import {DEFAULT_TEXT_BACKGROUND_RGB, DEFAULT_TEXT_FOREGROUND_RGB, resolveTextColorRgb} from "../../rendering/textColorPalette";
import type {UiDrawPainter} from "../node/uiDrawList";
import {UI_PIXEL_DEPTH} from "../node/uiPixelPaintTarget";
import type {UiPixelPaintTarget} from "../node/uiPixelPaintTarget";
import {SnappedUiRect} from "../node/uiSnapping";
import {edgeCoverage, markCoverage, roundedSquareDistance} from "./checkboxShapes";
import type {UiCheckboxMark} from "./checkboxShapes";
import type {UiCheckboxTheme} from "./uiCheckboxTheme";

const MIN_BOX_PX = 3;
const NO_COVERAGE = 0;
const UNCHECKED = "none";

export class UiCheckboxPainter implements UiDrawPainter<UiPixelPaintTarget> {
    private _mark: UiCheckboxMark = UNCHECKED;
    private _boxRgb = DEFAULT_TEXT_FOREGROUND_RGB;
    private _markRgb = DEFAULT_TEXT_BACKGROUND_RGB;
    private _emptyRgb = DEFAULT_TEXT_BACKGROUND_RGB;
    private _fillsEmpty = false;
    private _sizeRows = 0;
    private _cornerShare = 0;
    private _borderPx = 0;
    private _version = 0;
    private readonly _visible = new SnappedUiRect();

    public contentVersion(): number {
        return this._version;
    }

    public configure(mark: UiCheckboxMark, boxColor: TextColor, theme: Readonly<UiCheckboxTheme>): this {
        const boxRgb = resolveTextColorRgb(boxColor, DEFAULT_TEXT_FOREGROUND_RGB);
        const markRgb = resolveTextColorRgb(theme.markColor, DEFAULT_TEXT_BACKGROUND_RGB);
        const fillsEmpty = !TextColor.isDefault(theme.emptyColor);
        const emptyRgb = resolveTextColorRgb(theme.emptyColor, DEFAULT_TEXT_BACKGROUND_RGB);
        if (mark === this._mark && boxRgb === this._boxRgb && markRgb === this._markRgb && fillsEmpty === this._fillsEmpty && emptyRgb === this._emptyRgb
            && theme.sizeRows === this._sizeRows && theme.cornerShare === this._cornerShare && theme.borderPx === this._borderPx) return this;
        this._mark = mark;
        this._boxRgb = boxRgb;
        this._markRgb = markRgb;
        this._fillsEmpty = fillsEmpty;
        this._emptyRgb = emptyRgb;
        this._sizeRows = theme.sizeRows;
        this._cornerShare = theme.cornerShare;
        this._borderPx = theme.borderPx;
        this._version++;
        return this;
    }

    public paint(target: UiPixelPaintTarget, area: SnappedUiRect, clip: SnappedUiRect): void {
        const rowPx = area.bottom - area.top;
        const sizePx = Math.max(MIN_BOX_PX, Math.round(rowPx * this._sizeRows));
        const left = area.left + Math.floor((area.right - area.left - sizePx) * HALF), top = area.top + Math.floor((rowPx - sizePx) * HALF);
        const visible = this._visible.set(left, top, left + sizePx, top + sizePx).intersect(clip);
        if (visible.isEmpty) return;
        target.markDrawn(visible.left, visible.top, visible.right, visible.bottom);
        const halfPx = sizePx * HALF, radiusPx = sizePx * this._cornerShare;
        for (let y = visible.top; y < visible.bottom; y++) {
            const row = y * target.widthPx, boxY = y + HALF - top;
            for (let x = visible.left; x < visible.right; x++) {
                const boxX = x + HALF - left;
                const distance = roundedSquareDistance(boxX - halfPx, boxY - halfPx, halfPx, radiusPx);
                const outer = edgeCoverage(distance);
                if (outer > NO_COVERAGE) this.paintPixel(target, row + x, boxX, boxY, sizePx, distance, outer);
            }
        }
    }

    private paintPixel(target: UiPixelPaintTarget, index: number, boxX: number, boxY: number, sizePx: number, distance: number, outer: number): void {
        if (this._mark !== UNCHECKED) {
            target.blendRgb(index, UI_PIXEL_DEPTH, this._boxRgb, outer);
            const mark = markCoverage(this._mark, boxX, boxY, sizePx) * outer;
            if (mark > NO_COVERAGE) target.blendRgb(index, UI_PIXEL_DEPTH, this._markRgb, mark);
            return;
        }
        const inner = edgeCoverage(distance + this._borderPx);
        if (this._fillsEmpty && inner > NO_COVERAGE) target.blendRgb(index, UI_PIXEL_DEPTH, this._emptyRgb, inner);
        if (outer > inner) target.blendRgb(index, UI_PIXEL_DEPTH, this._boxRgb, outer - inner);
    }
}
