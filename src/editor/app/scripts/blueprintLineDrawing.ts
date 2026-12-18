import type {TextColor} from "@jsengine/engine/rendering";
import type {UiLines} from "@jsengine/engine/ui/lines";
import {isLinkSelected, pinEndOf, pinLayoutOf} from "../../model/blueprints";
import type {BlueprintCanvasController, BlueprintGraphLayout, BlueprintPoint, BlueprintPolyline, BlueprintSize, BlueprintView} from "../../model/blueprints";
import type {ShownBlueprintDebug} from "./blueprintDebugging";
import type {EditorAppBlueprintLook} from "./blueprintLook";
import {pinAnchorIn, pinEndAnchor, uiWireOf} from "./blueprintNodeBoxes";
import type {BlueprintNodeBoxes} from "./blueprintNodeBoxes";
import {pinColorOf, pinThicknessOf} from "./blueprintNodeLook";
import {drawBreakpoints, drawOutlines, rect} from "./blueprintNodeOutlines";
import {drawPinMarkers} from "./blueprintPinMarkers";

const THIN_LINE = 1;
const CANVAS_EDGE = 0;
const FIRST_STEP = 0;
const LAST_POINT_OFFSET = 1;
const NO_EXTRA_THICKNESS = 0;
const MIN_MINOR_GRID_GAP_UNITS = 0.75;

function polyline(lines: UiLines, line: BlueprintPolyline, color: TextColor, thickness: number): void {
    lines.polyline(line.xs, line.ys, color, thickness);
}

function gridLines(lines: UiLines, look: EditorAppBlueprintLook, origin: number, scale: number, extent: number, line: (at: number, color: TextColor) => void): void {
    const grid = look.gridOrNone;
    if (grid === undefined || !(grid.stepGraphUnits * scale > 0)) return;
    const first = Math.ceil(origin / grid.stepGraphUnits), minorShown = grid.stepGraphUnits * scale >= MIN_MINOR_GRID_GAP_UNITS;
    for (let step = first; (step * grid.stepGraphUnits - origin) * scale <= extent; step++) {
        const major = step % grid.stepsPerMajor === FIRST_STEP;
        if (major || minorShown) line((step * grid.stepGraphUnits - origin) * scale, major ? grid.major : grid.minor);
    }
}

export function drawGrid(lines: UiLines, view: BlueprintView, size: BlueprintSize, look: EditorAppBlueprintLook): void {
    gridLines(lines, look, view.origin.x, view.scale.x, size.width, (x, color) => lines.line(x, CANVAS_EDGE, x, size.height, color, THIN_LINE));
    gridLines(lines, look, view.origin.y, view.scale.y, size.height, (y, color) => lines.line(CANVAS_EDGE, y, size.width, y, color, THIN_LINE));
}

export function drawWires(lines: UiLines, layout: BlueprintGraphLayout, boxes: BlueprintNodeBoxes, canvas: BlueprintCanvasController, view: BlueprintView, look: EditorAppBlueprintLook, debug: ShownBlueprintDebug): void {
    const traced = debug.trace !== undefined;
    for (const wire of layout.wires) {
        const from = pinEndAnchor(layout, boxes, wire.link[0], "out"), to = pinEndAnchor(layout, boxes, wire.link[1], "in");
        if (from === undefined || to === undefined) continue;
        const selected = isLinkSelected(canvas.editor.selection, wire.link), lit = traced && debug.ran(pinEndOf(wire.link[0]).nodeId);
        const color = selected ? look.selection : traced && !lit ? look.debug.unlitWire : pinColorOf(look, wire.type);
        const extra = lit ? look.debug.litWireExtraThickness : NO_EXTRA_THICKNESS;
        polyline(lines, uiWireOf(from, to, view), color, selected ? look.wires.selectedThickness : pinThicknessOf(look, wire.type) + extra);
    }
}

function drawPendingWire(lines: UiLines, boxes: BlueprintNodeBoxes, canvas: BlueprintCanvasController, view: BlueprintView, look: EditorAppBlueprintLook): void {
    const pending = canvas.pendingWire;
    if (pending === undefined) return;
    const from = pending.from, box = boxes.get(from.end.nodeId);
    if (box === undefined) return;
    const anchor = pinAnchorIn(box, from.pin.direction, pinLayoutOf(canvas.editor.layout?.byId.get(from.end.nodeId), from.end.pin, from.pin.direction)?.row);
    const outward = from.pin.direction === "out", points = pending.points;
    const index = outward ? points.xs.length - LAST_POINT_OFFSET : FIRST_STEP;
    const pointer: BlueprintPoint = view.toUi({x: points.xs[index], y: points.ys[index]});
    const color = canvas.status === undefined ? pinColorOf(look, from.pin.type) : look.problem;
    polyline(lines, outward ? uiWireOf(anchor, pointer, view) : uiWireOf(pointer, anchor, view), color, pinThicknessOf(look, from.pin.type));
}

export function drawOverlay(lines: UiLines, layout: BlueprintGraphLayout, boxes: BlueprintNodeBoxes, canvas: BlueprintCanvasController, view: BlueprintView, look: EditorAppBlueprintLook, debug: ShownBlueprintDebug): void {
    drawOutlines(lines, layout, boxes, canvas, look, debug);
    const document = canvas.editor.document;
    if (document !== undefined) drawPinMarkers(lines, layout, document, boxes, look);
    drawBreakpoints(lines, layout, boxes, look, debug);
    drawPendingWire(lines, boxes, canvas, view, look);
    const marquee = canvas.marquee;
    if (marquee === undefined) return;
    const corner = view.toUi(marquee), far = view.toUi({x: marquee.x + marquee.width, y: marquee.y + marquee.height});
    rect(lines, corner.x, corner.y, far.x, far.y, look.selection, THIN_LINE);
}
