import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "../../engine/rendering/screenUnits";
import type {SceneGizmoMetrics} from "./sceneGizmos";
import type {ProjectViewArea} from "./projectViewPointer";
import type {OverlayScale, ScreenPoint} from "./viewProjection";

export const SCENE_OVERLAY_UNITS_PER_ROW = SCREEN_UNIT_HEIGHT_PER_WIDTH;

export const SCREEN_UNIT_GIZMO_METRICS: SceneGizmoMetrics = {handleLength: 9, hitDistance: 1, endSize: 1, ringRadius: 8, clickSlop: 0.5};

const VIEW_ORIGIN = 0;

export function sceneOverlayScaleOf(area: ProjectViewArea): OverlayScale | undefined {
    if (!(area.width > 0) || !(area.height > 0) || !(area.columns > 0) || !(area.rows > 0)) return undefined;
    return {originLeftPx: VIEW_ORIGIN, originTopPx: VIEW_ORIGIN, pxPerUnitX: area.width / area.columns, pxPerUnitY: area.height * SCENE_OVERLAY_UNITS_PER_ROW / area.rows};
}

export function sceneOverlayPointOf(area: ProjectViewArea, screenX: number, screenY: number): ScreenPoint {
    return {x: screenX - area.left, y: (screenY - area.top) * SCENE_OVERLAY_UNITS_PER_ROW};
}

export function uiUnitsOfOverlay(point: ScreenPoint, rootScale: number): ScreenPoint {
    return {x: point.x / rootScale, y: point.y / (SCENE_OVERLAY_UNITS_PER_ROW * rootScale)};
}
