import {NO_COVERED_SCREEN_EDGES} from "../../rendering/coveredScreenEdges";
import type {CoveredScreenEdges} from "../../rendering/coveredScreenEdges";
import {UI_POPUP_PLACEMENTS} from "./uiPopup";
import type {UiPopupPlacement} from "./uiPopup";
import type {UiOffset} from "../node/uiOffset";
import type {UiRect} from "../node/uiRect";
import type {UiTreeIndex} from "../node/uiTreeIndex";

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

export function edgesCoveringPopup(tree: UiTreeIndex, popupNode: number, covered: CoveredScreenEdges): CoveredScreenEdges {
    if (covered === NO_COVERED_SCREEN_EDGES) return covered;
    return tree.rootCoversWholeScreen[tree.roots.indexOf(popupNode)] ? NO_COVERED_SCREEN_EDGES : covered;
}

export function boxSafeArea(area: UiPopupAnchorBox, covered: CoveredScreenEdges, screenWidth: number, screenHeight: number): UiPopupAnchorBox {
    area.left = covered.left * screenWidth;
    area.top = covered.top * screenHeight;
    area.right = screenWidth - covered.right * screenWidth;
    area.bottom = screenHeight - covered.bottom * screenHeight;
    return area;
}

export function movePopupTo(offset: UiOffset, position: Readonly<UiPopupPosition>, area: Readonly<UiPopupAnchorBox>): boolean {
    const x = position.x - area.left, y = position.y - area.top;
    if (offset.x === x && offset.y === y && offset.anchorX === OFFSET_ANCHOR && offset.anchorY === OFFSET_ANCHOR) return false;
    offset.x = x;
    offset.y = y;
    offset.anchorX = OFFSET_ANCHOR;
    offset.anchorY = OFFSET_ANCHOR;
    return true;
}

function clampedInArea(start: number, extent: number, areaStart: number, areaEnd: number): number {
    return Math.max(areaStart, Math.min(start, areaEnd - extent));
}

function flippedStart(prefersAfter: boolean, before: number, after: number, extent: number, areaStart: number, areaEnd: number): number {
    const roomAfter = areaEnd - after, roomBefore = before - areaStart;
    const fitsAfter = extent <= roomAfter, fitsBefore = extent <= roomBefore;
    const placedAfter = prefersAfter
        ? fitsAfter || (!fitsBefore && roomAfter >= roomBefore)
        : !fitsBefore && (fitsAfter || roomAfter > roomBefore);
    return clampedInArea(placedAfter ? after : before - extent, extent, areaStart, areaEnd);
}

export function placePopup(
    placement: UiPopupPlacement,
    anchor: Readonly<UiPopupAnchorBox>,
    width: number,
    height: number,
    area: Readonly<UiPopupAnchorBox>,
    position: UiPopupPosition,
): UiPopupPosition {
    position.x = clampedInArea(anchor.left, width, area.left, area.right);
    position.y = flippedStart(placement === UI_POPUP_PLACEMENTS.below, anchor.top, anchor.bottom, height, area.top, area.bottom);
    return position;
}

export function placePopupAtPoint(x: number, y: number, width: number, height: number, area: Readonly<UiPopupAnchorBox>, position: UiPopupPosition): UiPopupPosition {
    position.x = flippedStart(PREFERS_AFTER, x, x, width, area.left, area.right);
    position.y = flippedStart(PREFERS_AFTER, y, y, height, area.top, area.bottom);
    return position;
}

export function placePopupRightOf(
    anchor: Readonly<UiPopupAnchorBox>,
    width: number,
    height: number,
    area: Readonly<UiPopupAnchorBox>,
    position: UiPopupPosition,
): UiPopupPosition {
    position.x = flippedStart(PREFERS_AFTER, anchor.left, anchor.right, width, area.left, area.right);
    position.y = clampedInArea(anchor.top, height, area.top, area.bottom);
    return position;
}
