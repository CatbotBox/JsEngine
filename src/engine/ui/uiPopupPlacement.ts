import {UI_POPUP_PLACEMENTS} from "./uiPopup";
import type {UiPopupPlacement} from "./uiPopup";

const SCREEN_START = 0;

export class UiPopupAnchorBox {
    public left = 0;
    public top = 0;
    public right = 0;
    public bottom = 0;
}

export class UiPopupPosition {
    public x = 0;
    public y = 0;
}

function clampedOnScreen(start: number, extent: number, screenExtent: number): number {
    return Math.max(SCREEN_START, Math.min(start, screenExtent - extent));
}

function placedTop(placement: UiPopupPlacement, anchor: Readonly<UiPopupAnchorBox>, height: number, screenHeight: number): number {
    const roomBelow = screenHeight - anchor.bottom, roomAbove = anchor.top - SCREEN_START;
    const fitsBelow = height <= roomBelow, fitsAbove = height <= roomAbove;
    const below = placement === UI_POPUP_PLACEMENTS.below
        ? fitsBelow || (!fitsAbove && roomBelow >= roomAbove)
        : !fitsAbove && (fitsBelow || roomBelow > roomAbove);
    return clampedOnScreen(below ? anchor.bottom : anchor.top - height, height, screenHeight);
}

export function placePopup(
    placement: UiPopupPlacement,
    anchor: Readonly<UiPopupAnchorBox>,
    width: number,
    height: number,
    screenWidth: number,
    screenHeight: number,
    position: UiPopupPosition,
): UiPopupPosition {
    position.x = clampedOnScreen(anchor.left, width, screenWidth);
    position.y = placedTop(placement, anchor, height, screenHeight);
    return position;
}
