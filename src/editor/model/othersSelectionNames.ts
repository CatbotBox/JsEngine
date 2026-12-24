import type {Entity} from "../../engine/core";
import type {EditorEntityBounds} from "../editorProtocol";
import type {CollabMember, CollabMemberId, CollabRgb} from "../project/collabProtocol";
import type {OthersSelection} from "./othersSelections";
import {isPointBounds, POINT_MARKER_RADIUS} from "./sceneSelectionShapes";
import {uiUnitsOfOverlay} from "./sceneViewArea";
import type {SceneOverlayState} from "./sceneViewController";
import {isInFront, overlayPointOf, overlayRectOf, projectedBoundsRect, projectPoint} from "./viewProjection";
import type {ScreenRect} from "./viewProjection";

export interface SelectionName {
    readonly text: string;
    readonly color: CollabRgb;
    readonly x: number;
    readonly y: number;
}

export const NAME_PADDING_COLUMNS = 1;

const NAME_ROWS = 1;
const NAME_SEPARATOR = ", ";
const VIEW_EDGE = 0;
const NO_NAMES: readonly SelectionName[] = [];

function outlineRectOf({info, scale}: SceneOverlayState, bounds: EditorEntityBounds): ScreenRect | undefined {
    if (!isPointBounds(bounds)) {
        const rect = projectedBoundsRect(info.worldToScreen, bounds.min, bounds.max);
        return rect === undefined ? undefined : overlayRectOf(scale, rect);
    }
    const projected = projectPoint(info.worldToScreen, bounds.min);
    if (!isInFront(projected)) return undefined;
    const {x, y} = overlayPointOf(scale, projected), radius = POINT_MARKER_RADIUS;
    return {left: x - radius, top: y - radius, right: x + radius, bottom: y + radius};
}

export function othersSelectionNamesOf(overlayOrNone: SceneOverlayState | undefined, others: readonly OthersSelection[], rootScale: number): readonly SelectionName[] {
    if (overlayOrNone === undefined || others.length === 0) return NO_NAMES;
    const {info, scale} = overlayOrNone;
    const viewEnd = uiUnitsOfOverlay(overlayPointOf(scale, {x: info.screenWidth, y: info.screenHeight}), rootScale);
    const boundsOf = new Map<Entity, EditorEntityBounds>(info.bounds.map(bounds => [bounds.entity, bounds]));
    const named = new Set<CollabMemberId>(), names: SelectionName[] = [];
    for (const {entity, members} of others) {
        const unnamed: readonly CollabMember[] = members.filter(member => !named.has(member.id));
        const bounds = boundsOf.get(entity);
        const outline = unnamed.length === 0 || bounds === undefined ? undefined : outlineRectOf(overlayOrNone, bounds);
        if (outline === undefined) continue;
        const start = uiUnitsOfOverlay({x: outline.left, y: outline.top}, rootScale), end = uiUnitsOfOverlay({x: outline.right, y: outline.bottom}, rootScale);
        if (end.x <= VIEW_EDGE || end.y <= VIEW_EDGE || start.x >= viewEnd.x || start.y >= viewEnd.y) continue;
        for (const member of unnamed) named.add(member.id);
        const text = unnamed.map(member => member.name).join(NAME_SEPARATOR);
        const columns = text.length + NAME_PADDING_COLUMNS + NAME_PADDING_COLUMNS;
        names.push({text, color: unnamed[0].color, x: Math.max(VIEW_EDGE, Math.min(start.x, viewEnd.x - columns)), y: Math.max(VIEW_EDGE, start.y - NAME_ROWS)});
    }
    return names;
}
