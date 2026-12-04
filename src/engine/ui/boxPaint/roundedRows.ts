import {HALF} from "../../math/units";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "../../rendering/screenUnits";
import type {SnappedUiRect} from "../node/uiSnapping";

const SQUARE_CORNER_PX = 0;
const NO_INSET_PX = 0;
const UNKNOWN_UNIT_PX = 0;

export function clampedCornerPx(radiusPx: number, left: number, top: number, right: number, bottom: number): number {
    return Math.max(SQUARE_CORNER_PX, Math.min(radiusPx, (right - left) * HALF, (bottom - top) * HALF));
}

export function roundedRowInsetPx(y: number, top: number, bottom: number, radiusPx: number): number {
    const rowCentre = y + HALF;
    const fromNearestEdge = Math.min(rowCentre - top, bottom - rowCentre);
    if (fromNearestEdge >= radiusPx) return NO_INSET_PX;
    const fromArcCentre = radiusPx - fromNearestEdge;
    return Math.max(NO_INSET_PX, Math.ceil(radiusPx - Math.sqrt(radiusPx * radiusPx - fromArcCentre * fromArcCentre) - HALF));
}

export function unitWidthPxOf(area: Readonly<SnappedUiRect>, widthUnits: number, heightUnits: number): number {
    const heightAcross = heightUnits * SCREEN_UNIT_HEIGHT_PER_WIDTH;
    const unitPx = widthUnits >= heightAcross ? (area.right - area.left) / widthUnits : (area.bottom - area.top) / heightAcross;
    return Number.isFinite(unitPx) ? Math.round(unitPx) : UNKNOWN_UNIT_PX;
}
