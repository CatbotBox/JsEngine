import type {TextColor} from "@jsengine/engine/rendering";
import type {UiLines} from "@jsengine/engine/ui/lines";
import {isLinkSelected, isNodeSelected, pinLayoutOf, problemsByNode} from "../../model/blueprints";
import type {BlueprintCanvasController, BlueprintGraphLayout, BlueprintPoint, BlueprintPolyline, BlueprintSize, BlueprintView} from "../../model/blueprints";
import type {EditorAppBlueprintLook} from "./blueprintLook";
import {pinAnchorIn, pinEndAnchor, uiWireOf} from "./blueprintNodeBoxes";
import type {BlueprintNodeBox, BlueprintNodeBoxes} from "./blueprintNodeBoxes";
import {pinColorOf, pinThicknessOf} from "./blueprintNodeLook";
import {drawPinMarkers} from "./blueprintPinMarkers";

const THIN_LINE = 1;
const CANVAS_EDGE = 0;
const FIRST_STEP = 0;
const LAST_POINT_OFFSET = 1;

function polyline(lines: UiLines, line: BlueprintPolyline, color: TextColor, thickness: number): void {
    lines.polyline(line.xs, line.ys, color, thickness);
}

function rect(lines: UiLines, left: number, top: number, right: number, bottom: number, color: TextColor, thickness: number): void {
    lines.polyline([left, right, right, left, left], [top, top, bottom, bottom, top], color, thickness);
}

function gridLines(lines: UiLines, look: EditorAppBlueprintLook, origin: number, scale: number, extent: number, line: (at: number, color: TextColor) => void): void {
    const grid = look.gridOrNone;
    if (grid === undefined || !(grid.stepGraphUnits * scale > 0)) return;
    const first = Math.ceil(origin / grid.stepGraphUnits);
    for (let step = first; (step * grid.stepGraphUnits - origin) * scale <= extent; step++) {
        const major = step % grid.stepsPerMajor === FIRST_STEP;
        line((step * grid.stepGraphUnits - origin) * scale, major ? grid.major : grid.minor);
    }
}

export function drawGrid(lines: UiLines, view: BlueprintView, size: BlueprintSize, look: EditorAppBlueprintLook): void {
    gridLines(lines, look, view.origin.x, view.scale.x, size.width, (x, color) => lines.line(x, CANVAS_EDGE, x, size.height, color, THIN_LINE));
    gridLines(lines, look, view.origin.y, view.scale.y, size.height, (y, color) => lines.line(CANVAS_EDGE, y, size.width, y, color, THIN_LINE));
}

export function drawWires(lines: UiLines, layout: BlueprintGraphLayout, boxes: BlueprintNodeBoxes, canvas: BlueprintCanvasController, look: EditorAppBlueprintLook): void {
    for (const wire of layout.wires) {
        const from = pinEndAnchor(layout, boxes, wire.link[0], "out"), to = pinEndAnchor(layout, boxes, wire.link[1], "in");
        if (from === undefined || to === undefined) continue;
        const selected = isLinkSelected(canvas.editor.selection, wire.link);
        const color = selected ? look.selection : pinColorOf(look, wire.type);
        polyline(lines, uiWireOf(from, to, canvas.view), color, selected ? look.wires.selectedThickness : pinThicknessOf(look, wire.type));
    }
}

function outline(lines: UiLines, box: BlueprintNodeBox, look: EditorAppBlueprintLook, color: TextColor): void {
    const outlines = look.outlinesOrNone;
    if (outlines === undefined) return;
    const gap = outlines.gap;
    rect(lines, box.left - gap, box.top - gap, box.left + box.width + gap, box.top + box.height + gap, color, outlines.thickness);
}

function drawOutlines(lines: UiLines, layout: BlueprintGraphLayout, boxes: BlueprintNodeBoxes, canvas: BlueprintCanvasController, look: EditorAppBlueprintLook): void {
    const report = canvas.editor.report;
    const problems = report === undefined ? undefined : problemsByNode(report, new Set(layout.byId.keys()));
    for (const node of layout.nodes) {
        const box = boxes.get(node.id);
        if (box === undefined) continue;
        if (isNodeSelected(canvas.editor.selection, node.id)) outline(lines, box, look, look.selection);
        else if (problems?.has(node.id) === true) outline(lines, box, look, look.problem);
    }
}

function drawPendingWire(lines: UiLines, boxes: BlueprintNodeBoxes, canvas: BlueprintCanvasController, look: EditorAppBlueprintLook): void {
    const pending = canvas.pendingWire;
    if (pending === undefined) return;
    const from = pending.from, box = boxes.get(from.end.nodeId);
    if (box === undefined) return;
    const anchor = pinAnchorIn(box, from.pin.direction, pinLayoutOf(canvas.editor.layout?.byId.get(from.end.nodeId), from.end.pin, from.pin.direction)?.row);
    const outward = from.pin.direction === "out", points = pending.points;
    const index = outward ? points.xs.length - LAST_POINT_OFFSET : FIRST_STEP;
    const pointer: BlueprintPoint = canvas.view.toUi({x: points.xs[index], y: points.ys[index]});
    const color = canvas.status === undefined ? pinColorOf(look, from.pin.type) : look.problem;
    polyline(lines, outward ? uiWireOf(anchor, pointer, canvas.view) : uiWireOf(pointer, anchor, canvas.view), color, pinThicknessOf(look, from.pin.type));
}

export function drawOverlay(lines: UiLines, layout: BlueprintGraphLayout, boxes: BlueprintNodeBoxes, canvas: BlueprintCanvasController, look: EditorAppBlueprintLook): void {
    drawOutlines(lines, layout, boxes, canvas, look);
    const document = canvas.editor.document;
    if (document !== undefined) drawPinMarkers(lines, layout, document, boxes, look);
    drawPendingWire(lines, boxes, canvas, look);
    const marquee = canvas.marquee;
    if (marquee === undefined) return;
    const corner = canvas.view.toUi(marquee), far = canvas.view.toUi({x: marquee.x + marquee.width, y: marquee.y + marquee.height});
    rect(lines, corner.x, corner.y, far.x, far.y, look.selection, THIN_LINE);
}
