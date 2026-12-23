import {UI_POPUP_PLACEMENTS} from "./uiPopup";
import type {UiPopupPlacement} from "./uiPopup";
import type {UiOffset} from "../node/uiOffset";
import type {UiRect} from "../node/uiRect";

const SCREEN_START = 0;
const PREFERS_AFTER = true;
const NO_EXTENT = 0;
const OFFSET_ANCHOR = 0;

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

export function isClippedAway(rect: Readonly<UiRect>): boolean {
    const hasArea = rect.width > NO_EXTENT && rect.height > NO_EXTENT;
    const outsideX = rect.x + rect.width <= rect.clipLeft || rect.x >= rect.clipRight;
    const outsideY = rect.y + rect.height <= rect.clipTop || rect.y >= rect.clipBottom;
    return hasArea && (outsideX || outsideY);
}

export function boxPopupAnchor(anchor: UiPopupAnchorBox, rect: Readonly<UiRect>, toPopupUnits: number): void {
    anchor.left = rect.x * toPopupUnits;
    anchor.top = rect.y * toPopupUnits;
    anchor.right = (rect.x + rect.width) * toPopupUnits;
    anchor.bottom = (rect.y + rect.height) * toPopupUnits;
}

export function movePopupTo(offset: UiOffset, position: Readonly<UiPopupPosition>): boolean {
    if (offset.x === position.x && offset.y === position.y && offset.anchorX === OFFSET_ANCHOR && offset.anchorY === OFFSET_ANCHOR) return false;
    offset.x = position.x;
    offset.y = position.y;
    offset.anchorX = OFFSET_ANCHOR;
    offset.anchorY = OFFSET_ANCHOR;
    return true;
}

function clampedOnScreen(start: number, extent: number, screenExtent: number): number {
    return Math.max(SCREEN_START, Math.min(start, screenExtent - extent));
}

function flippedStart(prefersAfter: boolean, before: number, after: number, extent: number, screenExtent: number): number {
    const roomAfter = screenExtent - after, roomBefore = before - SCREEN_START;
    const fitsAfter = extent <= roomAfter, fitsBefore = extent <= roomBefore;
    const placedAfter = prefersAfter
        ? fitsAfter || (!fitsBefore && roomAfter >= roomBefore)
        : !fitsBefore && (fitsAfter || roomAfter > roomBefore);
    return clampedOnScreen(placedAfter ? after : before - extent, extent, screenExtent);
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
    position.y = flippedStart(placement === UI_POPUP_PLACEMENTS.below, anchor.top, anchor.bottom, height, screenHeight);
    return position;
}

export function placePopupAtPoint(x: number, y: number, width: number, height: number, screenWidth: number, screenHeight: number, position: UiPopupPosition): UiPopupPosition {
    position.x = flippedStart(PREFERS_AFTER, x, x, width, screenWidth);
    position.y = flippedStart(PREFERS_AFTER, y, y, height, screenHeight);
    return position;
}

export function placePopupRightOf(
    anchor: Readonly<UiPopupAnchorBox>,
    width: number,
    height: number,
    screenWidth: number,
    screenHeight: number,
    position: UiPopupPosition,
): UiPopupPosition {
    position.x = flippedStart(PREFERS_AFTER, anchor.left, anchor.right, width, screenWidth);
    position.y = clampedOnScreen(anchor.top, height, screenHeight);
    return position;
}
