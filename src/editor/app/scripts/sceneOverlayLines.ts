import {FULL_TURN_RAD, HALF} from "@jsengine/engine/math";
import {TextColor} from "@jsengine/engine/rendering";
import type {UiLines} from "@jsengine/engine/ui/lines";
import type {EditorEntityBounds, EditorViewInfo} from "../../editorProtocol";
import {colliderWireframe} from "../../model/colliderGizmos";
import type {SceneGizmoHandle} from "../../model/sceneGizmos";
import {sameGizmoHandle} from "../../model/sceneGizmos";
import {isPointBounds, POINT_MARKER_RADIUS, selectedBoundsOf, selectedCollidersOf} from "../../model/sceneSelectionShapes";
import type {SelectionHierarchy} from "../../model/sceneSelectionShapes";
import type {OthersSelection} from "../../model/othersSelections";
import {uiUnitsOfOverlay} from "../../model/sceneViewArea";
import type {OutlinedTiles} from "../../model/sceneViewGestures";
import type {SceneOverlayState} from "../../model/sceneViewController";
import {isInFront, overlayPointOf, overlayRectOf, projectedBoundsRect, projectedBoxEdges, projectPoint, projectSegment} from "../../model/viewProjection";
import type {OverlayScale, ScreenPoint} from "../../model/viewProjection";

const AXIS_COLORS: readonly TextColor[] = [TextColor.hex("#ff5f57"), TextColor.hex("#5ad65a"), TextColor.hex("#4fa3f7")];
export const SELECTION_COLOR = TextColor.hex("#ffb347");
const HOVER_COLOR = TextColor.hex("#ffe066");
const RING_COLOR = TextColor.hex("#ffd166");
const CENTER_COLOR = TextColor.hex("#d8dee9");
const COLLIDER_COLOR = TextColor.hex("#7ee08a");
const TRIGGER_COLOR = TextColor.hex("#6fc8e8");
const HANDLE_THICKNESS = 2;
const OUTLINE_THICKNESS = 1;
const HANDLE_END_SIZE = 1;
const RING_SEGMENTS = 48;

class OverlayPen {
    public constructor(private readonly lines: UiLines, private readonly rootScale: number) {
    }

    public segment(from: ScreenPoint, to: ScreenPoint, color: TextColor, thickness: number): void {
        const start = uiUnitsOfOverlay(from, this.rootScale), end = uiUnitsOfOverlay(to, this.rootScale);
        this.lines.line(start.x, start.y, end.x, end.y, color, thickness);
    }

    public loop(corners: readonly ScreenPoint[], color: TextColor, thickness: number): void {
        corners.forEach((corner, index) => this.segment(corner, corners[(index + 1) % corners.length], color, thickness));
    }

    public square(center: ScreenPoint, size: number, color: TextColor, thickness: number): void {
        const half = size * HALF;
        this.loop([{x: center.x - half, y: center.y - half}, {x: center.x + half, y: center.y - half}, {x: center.x + half, y: center.y + half}, {x: center.x - half, y: center.y + half}], color, thickness);
    }
}

function drawOutline(pen: OverlayPen, {info, scale}: SceneOverlayState, bounds: EditorEntityBounds, color: TextColor): void {
    if (isPointBounds(bounds)) {
        const projected = projectPoint(info.worldToScreen, bounds.min);
        if (!isInFront(projected)) return;
        const point = overlayPointOf(scale, projected), radius = POINT_MARKER_RADIUS;
        pen.loop([{x: point.x, y: point.y - radius}, {x: point.x + radius, y: point.y}, {x: point.x, y: point.y + radius}, {x: point.x - radius, y: point.y}], color, OUTLINE_THICKNESS);
        return;
    }
    if (info.projection === "perspective") {
        for (const edge of projectedBoxEdges(info.worldToScreen, bounds.min, bounds.max)) pen.segment(overlayPointOf(scale, edge.from), overlayPointOf(scale, edge.to), color, OUTLINE_THICKNESS);
        return;
    }
    const rect = projectedBoundsRect(info.worldToScreen, bounds.min, bounds.max);
    if (rect === undefined) return;
    const box = overlayRectOf(scale, rect);
    pen.loop([{x: box.left, y: box.top}, {x: box.right, y: box.top}, {x: box.right, y: box.bottom}, {x: box.left, y: box.bottom}], color, OUTLINE_THICKNESS);
}

function drawOthersSelections(pen: OverlayPen, overlay: SceneOverlayState, others: readonly OthersSelection[]): void {
    for (const {entity, members} of others) {
        const bounds = overlay.info.bounds.find(candidate => candidate.entity === entity);
        if (bounds !== undefined) drawOutline(pen, overlay, bounds, TextColor.packedRgb(members[0].color));
    }
}

function drawColliders(pen: OverlayPen, info: EditorViewInfo, scale: OverlayScale, hierarchy: SelectionHierarchy): void {
    for (const shape of selectedCollidersOf(info, hierarchy)) {
        const color = shape.trigger ? TRIGGER_COLOR : COLLIDER_COLOR;
        for (const [from, to] of colliderWireframe(shape, info)) {
            const segment = projectSegment(info.worldToScreen, from, to);
            if (segment !== undefined) pen.segment(overlayPointOf(scale, segment.from), overlayPointOf(scale, segment.to), color, OUTLINE_THICKNESS);
        }
    }
}

function drawHandle(pen: OverlayPen, handle: SceneGizmoHandle, highlighted: boolean): void {
    if (handle.kind === "ring") {
        const corners = Array.from({length: RING_SEGMENTS}, (_, index) => {
            const angle = index * FULL_TURN_RAD / RING_SEGMENTS;
            return {x: handle.center.x + Math.cos(angle) * handle.radius, y: handle.center.y + Math.sin(angle) * handle.radius};
        });
        pen.loop(corners, highlighted ? HOVER_COLOR : RING_COLOR, HANDLE_THICKNESS);
        return;
    }
    if (handle.kind === "scaleCenter") {
        pen.square(handle.center, HANDLE_END_SIZE, highlighted ? HOVER_COLOR : CENTER_COLOR, HANDLE_THICKNESS);
        return;
    }
    if (handle.kind === "free") return;
    const color = highlighted ? HOVER_COLOR : AXIS_COLORS[handle.axisIndex];
    const {from, to} = handle.segment;
    pen.segment(from, to, color, HANDLE_THICKNESS);
    if (handle.kind === "scaleAxis") {
        pen.square(to, HANDLE_END_SIZE, color, HANDLE_THICKNESS);
        return;
    }
    const length = Math.hypot(to.x - from.x, to.y - from.y) || HANDLE_END_SIZE;
    const ux = (to.x - from.x) / length, uy = (to.y - from.y) / length, side = HANDLE_END_SIZE * HALF;
    pen.loop([{x: to.x + ux * HANDLE_END_SIZE, y: to.y + uy * HANDLE_END_SIZE}, {x: to.x - uy * side, y: to.y + ux * side}, {x: to.x + uy * side, y: to.y - ux * side}], color, HANDLE_THICKNESS);
}

function drawOutlinedTiles(pen: OverlayPen, {info, scale}: SceneOverlayState, {map, corner, opposite}: OutlinedTiles): void {
    const left = map.left + Math.min(corner.column, opposite.column) * map.tileWidth, right = map.left + (Math.max(corner.column, opposite.column) + 1) * map.tileWidth;
    const top = map.top + Math.min(corner.row, opposite.row) * map.tileHeight, bottom = map.top + (Math.max(corner.row, opposite.row) + 1) * map.tileHeight;
    const corners = ([[left, top, 0], [right, top, 0], [right, bottom, 0], [left, bottom, 0]] as const).map(at => overlayPointOf(scale, projectPoint(info.worldToScreen, at)));
    pen.loop(corners, HOVER_COLOR, HANDLE_THICKNESS);
}

export interface DrawnSelections extends SelectionHierarchy {
    readonly others: readonly OthersSelection[];
}

export function drawSceneOverlay(lines: UiLines, overlay: SceneOverlayState | undefined, selections: DrawnSelections, rootScale: number): void {
    lines.clear();
    if (overlay === undefined) return;
    const pen = new OverlayPen(lines, rootScale);
    drawOthersSelections(pen, overlay, selections.others);
    for (const bounds of selectedBoundsOf(overlay.info, selections.selection)) drawOutline(pen, overlay, bounds, SELECTION_COLOR);
    drawColliders(pen, overlay.info, overlay.scale, selections);
    if (overlay.outlinedTiles !== undefined) drawOutlinedTiles(pen, overlay, overlay.outlinedTiles);
    const highlighted = overlay.highlighted;
    for (const handle of overlay.handles) drawHandle(pen, handle, highlighted !== undefined && sameGizmoHandle(handle, highlighted));
}
