import type {TouchControlsLayout} from "../../engine/input/touchControlsCommandDecoding";
import {FIT_RESERVED_TO_CONTROLS, TouchControlsPlacement} from "../../engine/input/touchControlsPlacement";
import {HALF} from "../../engine/math/units";
import {NO_SAFE_AREA_INSETS} from "./safeAreaInsets";
import type {SafeAreaInsets} from "./safeAreaInsets";
import {groupedButtonsOf, hasTrackLevers, mainButtonOf, pauseButtonsOf} from "./touchControlsButtonPlaces";
import {buttonRowsHeightPx, buttonRowsWidthPx, COLUMN_BUTTONS_PER_ROW, LEVER_LENGTH_FRACTION_OF_STICK, MAIN_BUTTON_FRACTION_OF_STICK, OVERLAY_BUTTONS_PER_ROW} from "./touchControlsSizes";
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

export function reservesBand(area: ReservedTouchArea): boolean {
    return area.bottomPx > NOTHING_PX;
}

export function sameReservedArea(first: ReservedTouchArea, second: ReservedTouchArea): boolean {
    return first.leftPx === second.leftPx && first.rightPx === second.rightPx && first.bottomPx === second.bottomPx;
}

function leftStickPx(layout: TouchControlsLayout, sizes: TouchControlSizes): number {
    return layout.leftStick ? sizes.stickPx : NOTHING_PX;
}

function rightStickPx(layout: TouchControlsLayout, sizes: TouchControlSizes): number {
    return layout.rightStick || hasTrackLevers(layout) ? sizes.stickPx : NOTHING_PX;
}

function heightPxOf(stickPx: number, layout: TouchControlsLayout): number {
    return hasTrackLevers(layout) ? stickPx * LEVER_LENGTH_FRACTION_OF_STICK : stickPx;
}

function pauseButtonPx(layout: TouchControlsLayout, sizes: TouchControlSizes): number {
    return pauseButtonsOf(layout).length > 0 ? sizes.buttonPx : NOTHING_PX;
}

function rightColumnContentWidthPx(layout: TouchControlsLayout, sizes: TouchControlSizes): number {
    return Math.max(rightStickPx(layout, sizes), pauseButtonPx(layout, sizes), buttonRowsWidthPx(groupedButtonsOf(layout).length, COLUMN_BUTTONS_PER_ROW, sizes));
}

function rightBandContentHeightPx(layout: TouchControlsLayout, sizes: TouchControlSizes): number {
    const buttons = groupedButtonsOf(layout), stickPx = heightPxOf(rightStickPx(layout, sizes), layout);
    const mainButtonPx = mainButtonOf(buttons, layout) !== undefined ? sizes.stickPx * MAIN_BUTTON_FRACTION_OF_STICK : NOTHING_PX;
    const buttonsPx = Math.max(mainButtonPx, buttonRowsHeightPx(buttons.length, OVERLAY_BUTTONS_PER_ROW, sizes));
    if (stickPx === NOTHING_PX || buttonsPx === NOTHING_PX) return stickPx + buttonsPx;
    return stickPx + sizes.gapPx + buttonsPx;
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
    return fittedPx(Math.max(heightPxOf(leftStickPx(layout, sizes), layout), pauseButtonPx(layout, sizes), rightBandContentHeightPx(layout, sizes)), sizes);
}

function withInsetPx(controlsPx: number, insetPx: number): number {
    return controlsPx === NOTHING_PX ? NOTHING_PX : controlsPx + insetPx;
}

function liesOverPicture(placement: TouchControlsPlacement, isLandscape: boolean): boolean {
    switch (placement) {
        case TouchControlsPlacement.Overlay:
            return true;
        case TouchControlsPlacement.Beside:
            return false;
        case TouchControlsPlacement.OverlayInLandscape:
            return isLandscape;
    }
}

export function reservedTouchAreaOf(
    layout: TouchControlsLayout,
    fullWidthPx: number,
    fullHeightPx: number,
    sizes: TouchControlSizes,
    insets: SafeAreaInsets = NO_SAFE_AREA_INSETS,
): ReservedTouchArea {
    const isLandscape = fullWidthPx >= fullHeightPx;
    if (liesOverPicture(layout.placement, isLandscape)) return NO_RESERVED_AREA;
    if (isLandscape) {
        const controlsWidthPx = Math.min(columnWidthPx(layout, sizes), fullWidthPx * MAX_RESERVED_FRACTION * HALF);
        return {leftPx: withInsetPx(controlsWidthPx, insets.leftPx), rightPx: withInsetPx(controlsWidthPx, insets.rightPx), bottomPx: NOTHING_PX};
    }
    const controlsHeightPx = Math.min(bandHeightPx(layout, sizes), fullHeightPx * MAX_RESERVED_FRACTION);
    return {leftPx: NOTHING_PX, rightPx: NOTHING_PX, bottomPx: withInsetPx(controlsHeightPx, insets.bottomPx)};
}
