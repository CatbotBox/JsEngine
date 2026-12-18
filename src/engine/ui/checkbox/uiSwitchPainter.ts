import {HALF} from "../../math/units";
import {TextColor} from "../../rendering/textColor";
import {DEFAULT_TEXT_BACKGROUND_RGB, DEFAULT_TEXT_FOREGROUND_RGB, resolveTextColorRgb} from "../../rendering/textColorPalette";
import type {UiDrawPainter} from "../node/uiDrawList";
import {UI_PIXEL_DEPTH} from "../node/uiPixelPaintTarget";
import type {UiPixelPaintTarget} from "../node/uiPixelPaintTarget";
import {SnappedUiRect} from "../node/uiSnapping";
import {edgeCoverage, roundedBoxDistance} from "./checkboxShapes";
import type {UiCheckboxMark} from "./checkboxShapes";
import type {UiCheckboxTheme} from "./uiCheckboxTheme";

const MIN_TRACK_HEIGHT_PX = 4;
const TRACK_WIDTH_PER_HEIGHT = 2;
const KNOB_INSET_SHARE = 0.18;
const MIN_KNOB_INSET_PX = 1;
const NO_COVERAGE = 0;
const CENTRED_KNOB_OFFSET_PX = 0;
const SWITCHED_OFF = "none";
const MIXED = "dash";

export class UiSwitchPainter implements UiDrawPainter<UiPixelPaintTarget> {
    private _state: UiCheckboxMark = SWITCHED_OFF;
    private _trackRgb = DEFAULT_TEXT_FOREGROUND_RGB;
    private _knobRgb = DEFAULT_TEXT_BACKGROUND_RGB;
    private _emptyRgb = DEFAULT_TEXT_BACKGROUND_RGB;
    private _fillsEmpty = false;
    private _sizeRows = 0;
    private _borderPx = 0;
    private _version = 0;
    private readonly _visible = new SnappedUiRect();

    public contentVersion(): number {
        return this._version;
    }

    public configure(state: UiCheckboxMark, trackColor: TextColor, theme: Readonly<UiCheckboxTheme>): this {
        const trackRgb = resolveTextColorRgb(trackColor, DEFAULT_TEXT_FOREGROUND_RGB);
        const knobRgb = resolveTextColorRgb(theme.markColor, DEFAULT_TEXT_BACKGROUND_RGB);
        const fillsEmpty = !TextColor.isDefault(theme.emptyColor);
        const emptyRgb = resolveTextColorRgb(theme.emptyColor, DEFAULT_TEXT_BACKGROUND_RGB);
        if (state === this._state && trackRgb === this._trackRgb && knobRgb === this._knobRgb && fillsEmpty === this._fillsEmpty
            && emptyRgb === this._emptyRgb && theme.sizeRows === this._sizeRows && theme.borderPx === this._borderPx) return this;
        this._state = state;
        this._trackRgb = trackRgb;
        this._knobRgb = knobRgb;
        this._fillsEmpty = fillsEmpty;
        this._emptyRgb = emptyRgb;
        this._sizeRows = theme.sizeRows;
        this._borderPx = theme.borderPx;
        this._version++;
        return this;
    }

    public paint(target: UiPixelPaintTarget, area: SnappedUiRect, clip: SnappedUiRect): void {
        const rowPx = area.bottom - area.top, areaWidthPx = area.right - area.left;
        const heightPx = Math.max(MIN_TRACK_HEIGHT_PX, Math.round(rowPx * this._sizeRows));
        const widthPx = Math.min(areaWidthPx, heightPx * TRACK_WIDTH_PER_HEIGHT);
        const left = area.left + Math.floor((areaWidthPx - widthPx) * HALF), top = area.top + Math.floor((rowPx - heightPx) * HALF);
        const visible = this._visible.set(left, top, left + widthPx, top + heightPx).intersect(clip);
        if (visible.isEmpty) return;
        target.markDrawn(visible.left, visible.top, visible.right, visible.bottom);
        const halfWidthPx = widthPx * HALF, halfHeightPx = heightPx * HALF;
        const knobRadiusPx = halfHeightPx - Math.max(MIN_KNOB_INSET_PX, Math.round(heightPx * KNOB_INSET_SHARE));
        const knobOffsetPx = this.knobOffsetPx(halfWidthPx, halfHeightPx);
        for (let y = visible.top; y < visible.bottom; y++) {
            const row = y * target.widthPx, dy = y + HALF - top - halfHeightPx;
            for (let x = visible.left; x < visible.right; x++) {
                const dx = x + HALF - left - halfWidthPx;
                const distance = roundedBoxDistance(dx, dy, halfWidthPx, halfHeightPx, halfHeightPx);
                const outer = edgeCoverage(distance);
                if (outer <= NO_COVERAGE) continue;
                const knob = edgeCoverage(Math.hypot(dx - knobOffsetPx, dy) - knobRadiusPx) * outer;
                this.paintPixel(target, row + x, distance, outer, knob);
            }
        }
    }

    private paintPixel(target: UiPixelPaintTarget, index: number, distance: number, outer: number, knob: number): void {
        if (this._state !== SWITCHED_OFF) {
            target.blendRgb(index, UI_PIXEL_DEPTH, this._trackRgb, outer);
            if (knob > NO_COVERAGE) target.blendRgb(index, UI_PIXEL_DEPTH, this._knobRgb, knob);
            return;
        }
        const inner = edgeCoverage(distance + this._borderPx);
        if (this._fillsEmpty && inner > NO_COVERAGE) target.blendRgb(index, UI_PIXEL_DEPTH, this._emptyRgb, inner);
        if (outer > inner) target.blendRgb(index, UI_PIXEL_DEPTH, this._trackRgb, outer - inner);
        if (knob > NO_COVERAGE) target.blendRgb(index, UI_PIXEL_DEPTH, this._trackRgb, knob);
    }

    private knobOffsetPx(halfWidthPx: number, halfHeightPx: number): number {
        if (this._state === MIXED) return CENTRED_KNOB_OFFSET_PX;
        const travelPx = halfWidthPx - halfHeightPx;
        return this._state === SWITCHED_OFF ? -travelPx : travelPx;
    }
}
