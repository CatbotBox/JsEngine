import type {Entity} from "@jsengine/engine/core";
import {FULL_TURN_RAD, HALF} from "@jsengine/engine/math";
import {TextColor} from "@jsengine/engine/rendering";
import type {UiLines} from "@jsengine/engine/ui/lines";
import type {EditorViewInfo} from "../../editorProtocol";
import {colliderWireframe} from "../../model/colliderGizmos";
import type {SceneGizmoHandle} from "../../model/sceneGizmos";
import {sameGizmoHandle} from "../../model/sceneGizmos";
import {selectedBoundsOf, selectedCollidersOf} from "../../model/sceneSelectionShapes";
import type {SelectionHierarchy} from "../../model/sceneSelectionShapes";
import {uiUnitsOfOverlay} from "../../model/sceneViewArea";
import type {SceneOverlayState} from "../../model/sceneViewController";
import {isInFront, overlayPointOf, overlayRectOf, projectedBoundsRect, projectedBoxEdges, projectPoint, projectSegment} from "../../model/viewProjection";
import type {OverlayScale, ScreenPoint} from "../../model/viewProjection";

const AXIS_COLORS: readonly TextColor[] = [TextColor.rgb(0xff, 0x5f, 0x57), TextColor.rgb(0x5a, 0xd6, 0x5a), TextColor.rgb(0x4f, 0xa3, 0xf7)];
const SELECTION_COLOR = TextColor.rgb(0xff, 0xb3, 0x47);
const HOVER_COLOR = TextColor.rgb(0xff, 0xe0, 0x66);
const RING_COLOR = TextColor.rgb(0xff, 0xd1, 0x66);
const CENTER_COLOR = TextColor.rgb(0xd8, 0xde, 0xe9);
const COLLIDER_COLOR = TextColor.rgb(0x7e, 0xe0, 0x8a);
const TRIGGER_COLOR = TextColor.rgb(0x6f, 0xc8, 0xe8);
const HANDLE_THICKNESS = 2;
const OUTLINE_THICKNESS = 1;
const POINT_MARKER_RADIUS = 1;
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

function drawBounds(pen: OverlayPen, info: EditorViewInfo, scale: OverlayScale, selection: readonly Entity[]): void {
    for (const bounds of selectedBoundsOf(info, selection)) {
        if (bounds.min.every((value, index) => value === bounds.max[index])) {
            const projected = projectPoint(info.worldToScreen, bounds.min);
            if (!isInFront(projected)) continue;
            const point = overlayPointOf(scale, projected), radius = POINT_MARKER_RADIUS;
            pen.loop([{x: point.x, y: point.y - radius}, {x: point.x + radius, y: point.y}, {x: point.x, y: point.y + radius}, {x: point.x - radius, y: point.y}], SELECTION_COLOR, OUTLINE_THICKNESS);
        } else if (info.projection === "orthographic") {
            const rect = projectedBoundsRect(info.worldToScreen, bounds.min, bounds.max);
            if (rect === undefined) continue;
            const box = overlayRectOf(scale, rect);
            pen.loop([{x: box.left, y: box.top}, {x: box.right, y: box.top}, {x: box.right, y: box.bottom}, {x: box.left, y: box.bottom}], SELECTION_COLOR, OUTLINE_THICKNESS);
        } else {
            for (const edge of projectedBoxEdges(info.worldToScreen, bounds.min, bounds.max)) pen.segment(overlayPointOf(scale, edge.from), overlayPointOf(scale, edge.to), SELECTION_COLOR, OUTLINE_THICKNESS);
        }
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

export function drawSceneOverlay(lines: UiLines, overlay: SceneOverlayState | undefined, hierarchy: SelectionHierarchy, rootScale: number): void {
    lines.clear();
    if (overlay === undefined) return;
    const pen = new OverlayPen(lines, rootScale);
    drawBounds(pen, overlay.info, overlay.scale, hierarchy.selection);
    drawColliders(pen, overlay.info, overlay.scale, hierarchy);
    const highlighted = overlay.highlighted;
    for (const handle of overlay.handles) drawHandle(pen, handle, highlighted !== undefined && sameGizmoHandle(handle, highlighted));
}
