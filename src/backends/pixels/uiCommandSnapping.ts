import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "../../engine/rendering/screenUnits";
import {
    UI_DRAW_CLIP_BOTTOM,
    UI_DRAW_CLIP_LEFT,
    UI_DRAW_CLIP_RIGHT,
    UI_DRAW_CLIP_TOP,
    UI_DRAW_FLOATS,
    UI_DRAW_HEIGHT,
    UI_DRAW_WIDTH,
    UI_DRAW_X,
    UI_DRAW_Y,
} from "../../engine/ui/node/uiDrawList";
import type {UiDrawList} from "../../engine/ui/node/uiDrawList";
import {snappedUiEdge} from "../../engine/ui/node/uiSnapping";
import type {SnappedUiRect} from "../../engine/ui/node/uiSnapping";
import {uiUnitWidthPx} from "./uiPixelScaleSnappingSystem";

export function commandUnitWidthPx(list: UiDrawList, command: number, pixelsPerScreenUnitX: number): number {
    return uiUnitWidthPx(list.slotScales[list.scaleSlots[command]], pixelsPerScreenUnitX);
}

export function unitHeightPxOf(unitWidthPx: number): number {
    return unitWidthPx * SCREEN_UNIT_HEIGHT_PER_WIDTH;
}

export function snapCommandClip(list: UiDrawList, command: number, unitWidthPx: number, unitHeightPx: number, widthPx: number, heightPx: number, clip: SnappedUiRect): SnappedUiRect {
    const base = command * UI_DRAW_FLOATS, geometry = list.geometry;
    return clip.snapEdges(
        geometry[base + UI_DRAW_CLIP_LEFT], geometry[base + UI_DRAW_CLIP_TOP],
        geometry[base + UI_DRAW_CLIP_RIGHT], geometry[base + UI_DRAW_CLIP_BOTTOM], unitWidthPx, unitHeightPx,
    ).clampTo(widthPx, heightPx);
}

export function snapCommandRect(list: UiDrawList, command: number, unitWidthPx: number, unitHeightPx: number, rect: SnappedUiRect): SnappedUiRect {
    const base = command * UI_DRAW_FLOATS, geometry = list.geometry;
    return rect.snapRect(geometry[base + UI_DRAW_X], geometry[base + UI_DRAW_Y], geometry[base + UI_DRAW_WIDTH], geometry[base + UI_DRAW_HEIGHT], unitWidthPx, unitHeightPx);
}

export function snapImageRect(list: UiDrawList, command: number, unitWidthPx: number, unitHeightPx: number, rect: SnappedUiRect): SnappedUiRect {
    const base = command * UI_DRAW_FLOATS, geometry = list.geometry;
    const left = snappedUiEdge(geometry[base + UI_DRAW_X], unitWidthPx), top = snappedUiEdge(geometry[base + UI_DRAW_Y], unitHeightPx);
    return rect.set(left, top, left + snappedUiEdge(geometry[base + UI_DRAW_WIDTH], unitWidthPx), top + snappedUiEdge(geometry[base + UI_DRAW_HEIGHT], unitHeightPx));
}
