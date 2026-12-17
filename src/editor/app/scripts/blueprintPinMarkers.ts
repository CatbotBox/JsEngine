import type {TextColor} from "@jsengine/engine/rendering";
import type {UiLines} from "@jsengine/engine/ui/lines";
import {EXEC_PIN_TYPE, pinReference} from "../../model/blueprints";
import type {BlueprintDocument, BlueprintGraphLayout, BlueprintPoint} from "../../model/blueprints";
import type {EditorAppBlueprintLook, EditorAppBlueprintMarkers} from "./blueprintLook";
import {pinAnchorIn} from "./blueprintNodeBoxes";
import type {BlueprintNodeBoxes} from "./blueprintNodeBoxes";
import {pinColorOf} from "./blueprintNodeLook";

const CIRCLE_SEGMENTS = 12;
const FULL_TURN_RAD = 2 * Math.PI;
const FILL_SCALE = 0.5;
const UNSCALED = 1;

const EXEC_SHAPE: readonly BlueprintPoint[] = [{x: -1, y: -1}, {x: 1, y: 0}, {x: -1, y: 1}, {x: -1, y: -1}];
const DATA_SHAPE: readonly BlueprintPoint[] = Array.from({length: CIRCLE_SEGMENTS + 1}, (_, index) => {
    const angle = index / CIRCLE_SEGMENTS * FULL_TURN_RAD;
    return {x: Math.cos(angle), y: Math.sin(angle)};
});

function drawShape(lines: UiLines, shape: readonly BlueprintPoint[], at: BlueprintPoint, markers: EditorAppBlueprintMarkers, scale: number, color: TextColor, thickness: number): void {
    lines.polyline(shape.map(point => at.x + point.x * markers.radiusX * scale), shape.map(point => at.y + point.y * markers.radiusY * scale), color, thickness);
}

export function drawDot(lines: UiLines, at: BlueprintPoint, markers: EditorAppBlueprintMarkers, color: TextColor): void {
    drawShape(lines, DATA_SHAPE, at, markers, FILL_SCALE, color, markers.filledPx);
    drawShape(lines, DATA_SHAPE, at, markers, UNSCALED, color, markers.outlinePx);
}

export function drawPinMarkers(lines: UiLines, layout: BlueprintGraphLayout, document: BlueprintDocument, boxes: BlueprintNodeBoxes, look: EditorAppBlueprintLook): void {
    const markers = look.markersOrNone;
    if (markers === undefined) return;
    const linkedOutputs = new Set(document.links.map(link => link[0])), linkedInputs = new Set(document.links.map(link => link[1]));
    for (const node of layout.nodes) {
        const box = boxes.get(node.id);
        if (box === undefined) continue;
        for (const placed of node.pins) {
            const at = pinAnchorIn(box, placed.pin.direction, placed.row), color = pinColorOf(look, placed.pin.type);
            const shape = placed.pin.type === EXEC_PIN_TYPE ? EXEC_SHAPE : DATA_SHAPE;
            if ((placed.pin.direction === "in" ? linkedInputs : linkedOutputs).has(pinReference(placed.end))) drawShape(lines, shape, at, markers, FILL_SCALE, color, markers.filledPx);
            drawShape(lines, shape, at, markers, UNSCALED, color, markers.outlinePx);
        }
    }
}
