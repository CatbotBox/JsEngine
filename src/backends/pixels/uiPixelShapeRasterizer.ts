import {HALF} from "../../engine/math/units";
import {SnappedUiRect} from "../../engine/ui/node/uiSnapping";
import type {PixelFramebuffer} from "./pixelFramebuffer";
import {SQUARE_CORNER_RADIUS_PX} from "./uiShapePlacement";
import type {UiShapeSink} from "./uiShapePlacement";

const NO_INSET_PX = 0;
const ROW_HEIGHT_PX = 1;

function roundedRowInsetPx(y: number, top: number, bottom: number, radiusPx: number): number {
    const rowCentre = y + HALF;
    const fromNearestEdge = Math.min(rowCentre - top, bottom - rowCentre);
    if (fromNearestEdge >= radiusPx) return NO_INSET_PX;
    const fromArcCentre = radiusPx - fromNearestEdge;
    return Math.max(NO_INSET_PX, Math.ceil(radiusPx - Math.sqrt(radiusPx * radiusPx - fromArcCentre * fromArcCentre) - HALF));
}

export class UiPixelShapeRasterizer implements UiShapeSink {
    private readonly _area = new SnappedUiRect();
    private _framebuffer: PixelFramebuffer | undefined;

    public constructor(private readonly _clip: SnappedUiRect) {
    }

    public begin(framebuffer: PixelFramebuffer): void {
        this._framebuffer = framebuffer;
    }

    public fillShape(left: number, top: number, right: number, bottom: number, cornerRadiusPx: number, rgb: number): void {
        if (cornerRadiusPx <= SQUARE_CORNER_RADIUS_PX) {
            this.fill(left, top, right, bottom, rgb);
            return;
        }
        for (let y = top; y < bottom; y++) {
            const inset = roundedRowInsetPx(y, top, bottom, cornerRadiusPx);
            this.fill(left + inset, y, right - inset, y + ROW_HEIGHT_PX, rgb);
        }
    }

    public outlineShape(left: number, top: number, right: number, bottom: number, thicknessPx: number, outerRadiusPx: number, innerRadiusPx: number, rgb: number): void {
        if (outerRadiusPx > SQUARE_CORNER_RADIUS_PX) {
            this.roundedOutline(left, top, right, bottom, thicknessPx, outerRadiusPx, innerRadiusPx, rgb);
            return;
        }
        this.fill(left, top, right, Math.min(bottom, top + thicknessPx), rgb);
        this.fill(left, Math.max(top, bottom - thicknessPx), right, bottom, rgb);
        this.fill(left, top, Math.min(right, left + thicknessPx), bottom, rgb);
        this.fill(Math.max(left, right - thicknessPx), top, right, bottom, rgb);
    }

    private roundedOutline(left: number, top: number, right: number, bottom: number, thicknessPx: number, outerRadiusPx: number, innerRadiusPx: number, rgb: number): void {
        const innerLeft = left + thicknessPx, innerTop = top + thicknessPx, innerRight = right - thicknessPx, innerBottom = bottom - thicknessPx;
        for (let y = top; y < bottom; y++) {
            const outerInset = roundedRowInsetPx(y, top, bottom, outerRadiusPx);
            if (y < innerTop || y >= innerBottom || innerLeft >= innerRight) {
                this.fill(left + outerInset, y, right - outerInset, y + ROW_HEIGHT_PX, rgb);
                continue;
            }
            const innerInset = roundedRowInsetPx(y, innerTop, innerBottom, innerRadiusPx);
            this.fill(left + outerInset, y, innerLeft + innerInset, y + ROW_HEIGHT_PX, rgb);
            this.fill(innerRight - innerInset, y, right - outerInset, y + ROW_HEIGHT_PX, rgb);
        }
    }

    private fill(left: number, top: number, right: number, bottom: number, rgb: number): void {
        const framebuffer = this._framebuffer;
        const area = this._area.set(left, top, right, bottom).intersect(this._clip);
        if (framebuffer === undefined || area.isEmpty) return;
        framebuffer.markDrawn(area.left, area.top, area.right, area.bottom);
        framebuffer.fillFrontmostRgb(area.left, area.top, area.right, area.bottom, rgb);
    }
}
