import type {TextColor} from "@jsengine/engine/rendering";
import type {UiLines} from "@jsengine/engine/ui/lines";
import {isNodeSelected, problemsByNode, worstSeverityOf} from "../../model/blueprints";
import type {BlueprintCanvasController, BlueprintGraphLayout, BlueprintReportProblem} from "../../model/blueprints";
import type {ShownBlueprintDebug} from "./blueprintDebugging";
import {problemColorOf} from "./blueprintLook";
import type {EditorAppBlueprintLook} from "./blueprintLook";
import type {BlueprintNodeBox, BlueprintNodeBoxes} from "./blueprintNodeBoxes";
import {drawDot} from "./blueprintPinMarkers";

const HALF = 0.5;
const NO_PROBLEMS: readonly BlueprintReportProblem[] = [];

export function rect(lines: UiLines, left: number, top: number, right: number, bottom: number, color: TextColor, thickness: number): void {
    lines.polyline([left, right, right, left, left], [top, top, bottom, bottom, top], color, thickness);
}

function outline(lines: UiLines, box: BlueprintNodeBox, look: EditorAppBlueprintLook, color: TextColor): void {
    const outlines = look.outlinesOrNone;
    if (outlines === undefined) return;
    const gap = outlines.gap;
    rect(lines, box.left - gap, box.top - gap, box.left + box.width + gap, box.top + box.height + gap, color, outlines.thickness);
}

export function drawOutlines(lines: UiLines, layout: BlueprintGraphLayout, boxes: BlueprintNodeBoxes, canvas: BlueprintCanvasController, look: EditorAppBlueprintLook, debug: ShownBlueprintDebug): void {
    const report = canvas.editor.report;
    const problems = report === undefined ? undefined : problemsByNode(report, new Set(layout.byId.keys()));
    for (const node of layout.nodes) {
        const box = boxes.get(node.id);
        if (box === undefined) continue;
        const severity = worstSeverityOf(problems?.get(node.id) ?? NO_PROBLEMS);
        if (debug.hitNodeId === node.id) outline(lines, box, look, look.debug.hit);
        else if (isNodeSelected(canvas.editor.selection, node.id)) outline(lines, box, look, look.selection);
        else if (severity !== undefined) outline(lines, box, look, problemColorOf(look, severity));
        else if (debug.ran(node.id)) outline(lines, box, look, look.debug.ran);
    }
}

export function drawBreakpoints(lines: UiLines, layout: BlueprintGraphLayout, boxes: BlueprintNodeBoxes, look: EditorAppBlueprintLook, debug: ShownBlueprintDebug): void {
    const marker = look.debug.breakpointMarkerOrNone;
    if (marker === undefined) return;
    for (const node of layout.nodes) {
        const box = boxes.get(node.id);
        if (box !== undefined && debug.hasBreakpoint(node.id)) drawDot(lines, {x: box.left, y: box.top + box.header * HALF}, marker, look.debug.breakpoint);
    }
}
