import type {TouchControlsLayout} from "../../engine/input/touchControlsCommandDecoding";
import {FIT_RESERVED_TO_CONTROLS, TouchControlsPlacement} from "../../engine/input/touchControlsPlacement";
import {HALF} from "../../engine/math/units";
import {buttonRowsHeightPx, buttonRowsWidthPx, COLUMN_BUTTONS_PER_ROW, OVERLAY_BUTTONS_PER_ROW} from "./touchControlsSizes";
import type {TouchControlSizes} from "./touchControlsSizes";

export const MAX_RESERVED_FRACTION = HALF;

const NOTHING_PX = 0;
const GAPS_AROUND_CONTROLS = 2;

export interface ReservedTouchArea {
    readonly leftPx: number;
    readonly rightPx: number;
    readonly bottomPx: number;
}

export const NO_RESERVED_AREA: ReservedTouchArea = {leftPx: NOTHING_PX, rightPx: NOTHING_PX, bottomPx: NOTHING_PX};

export function reservesColumns(area: ReservedTouchArea): boolean {
    return area.leftPx > NOTHING_PX || area.rightPx > NOTHING_PX;
}

export function sameReservedArea(first: ReservedTouchArea, second: ReservedTouchArea): boolean {
    return first.leftPx === second.leftPx && first.rightPx === second.rightPx && first.bottomPx === second.bottomPx;
}

function leftStickPx(layout: TouchControlsLayout, sizes: TouchControlSizes): number {
    return layout.leftStick ? sizes.stickPx : NOTHING_PX;
}

function rightColumnContentWidthPx(layout: TouchControlsLayout, sizes: TouchControlSizes): number {
    const stickPx = layout.rightStick ? sizes.stickPx : NOTHING_PX;
    return Math.max(stickPx, buttonRowsWidthPx(layout.buttons.length, COLUMN_BUTTONS_PER_ROW, sizes));
}

function rightBandContentHeightPx(layout: TouchControlsLayout, sizes: TouchControlSizes): number {
    const buttonsPx = buttonRowsHeightPx(layout.buttons.length, OVERLAY_BUTTONS_PER_ROW, sizes);
    if (!layout.rightStick) return buttonsPx;
    return buttonsPx === NOTHING_PX ? sizes.stickPx : sizes.stickPx + sizes.gapPx + buttonsPx;
}

function fittedPx(contentPx: number, sizes: TouchControlSizes): number {
    return contentPx === NOTHING_PX ? NOTHING_PX : contentPx + GAPS_AROUND_CONTROLS * sizes.gapPx;
}

function columnWidthPx(layout: TouchControlsLayout, sizes: TouchControlSizes): number {
    if (layout.reservedCssPx > FIT_RESERVED_TO_CONTROLS) return layout.reservedCssPx;
    return fittedPx(Math.max(leftStickPx(layout, sizes), rightColumnContentWidthPx(layout, sizes)), sizes);
}

function bandHeightPx(layout: TouchControlsLayout, sizes: TouchControlSizes): number {
    if (layout.reservedCssPx > FIT_RESERVED_TO_CONTROLS) return layout.reservedCssPx;
    return fittedPx(Math.max(leftStickPx(layout, sizes), rightBandContentHeightPx(layout, sizes)), sizes);
}

export function reservedTouchAreaOf(layout: TouchControlsLayout, fullWidthPx: number, fullHeightPx: number, sizes: TouchControlSizes): ReservedTouchArea {
    if (layout.placement !== TouchControlsPlacement.Beside) return NO_RESERVED_AREA;
    if (fullWidthPx >= fullHeightPx) {
        const columnPx = Math.min(columnWidthPx(layout, sizes), fullWidthPx * MAX_RESERVED_FRACTION * HALF);
        return {leftPx: columnPx, rightPx: columnPx, bottomPx: NOTHING_PX};
    }
    return {leftPx: NOTHING_PX, rightPx: NOTHING_PX, bottomPx: Math.min(bandHeightPx(layout, sizes), fullHeightPx * MAX_RESERVED_FRACTION)};
}
