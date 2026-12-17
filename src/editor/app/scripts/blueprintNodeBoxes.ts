import {NODE_FOOTER_HEIGHT, NODE_HEADER_HEIGHT, NODE_WIDTH, PIN_ROW_HEIGHT, pinEndOf, pinLayoutOf, WIRE_DRAW_SAMPLES, wirePoints} from "../../model/blueprints";
import type {BlueprintGraphLayout, BlueprintNodeLayout, BlueprintPoint, BlueprintPolyline, BlueprintReportPinDirection, BlueprintView} from "../../model/blueprints";

export interface BlueprintNodeBox {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
    readonly header: number;
    readonly row: number;
}

export type BlueprintNodeBoxes = ReadonlyMap<string, BlueprintNodeBox>;

const EXACT_PLACEMENT = 0;
const ROW_MIDDLE = 0.5;
const HEADER_MIDDLE = 0.5;

function snapped(value: number, step: number): number {
    return step > EXACT_PLACEMENT ? Math.round(value / step) * step : value;
}

function atLeastOneStep(value: number, step: number): number {
    return step > EXACT_PLACEMENT ? Math.max(step, snapped(value, step)) : value;
}

export function snapOriginToCells(view: BlueprintView, step: number): void {
    if (!(step > EXACT_PLACEMENT)) return;
    const scale = view.scale, origin = view.origin;
    const cellX = step / scale.x, cellY = step / scale.y;
    const x = Math.round(origin.x / cellX) * cellX, y = Math.round(origin.y / cellY) * cellY;
    if (x !== origin.x || y !== origin.y) view.setOrigin({x, y});
}

export function rowCountOf(node: BlueprintNodeLayout): number {
    return Math.round((node.rect.height - NODE_HEADER_HEIGHT - NODE_FOOTER_HEIGHT) / PIN_ROW_HEIGHT);
}

export function nodeBoxOf(node: BlueprintNodeLayout, view: BlueprintView, step: number): BlueprintNodeBox {
    const scale = view.scale, corner = view.toUi(node.rect);
    const header = atLeastOneStep(NODE_HEADER_HEIGHT * scale.y, step), row = atLeastOneStep(PIN_ROW_HEIGHT * scale.y, step);
    const footer = snapped(NODE_FOOTER_HEIGHT * scale.y, step);
    const firstPin = corner.y + (NODE_HEADER_HEIGHT + PIN_ROW_HEIGHT * ROW_MIDDLE) * scale.y;
    const top = step > EXACT_PLACEMENT ? Math.floor(firstPin / step) * step - header : corner.y;
    return {left: snapped(corner.x, step), top, width: snapped(NODE_WIDTH * scale.x, step), height: header + rowCountOf(node) * row + footer, header, row};
}

export function nodeBoxesOf(layout: BlueprintGraphLayout, view: BlueprintView, step: number): BlueprintNodeBoxes {
    return new Map(layout.nodes.map(node => [node.id, nodeBoxOf(node, view, step)]));
}

export function pinAnchorIn(box: BlueprintNodeBox, direction: BlueprintReportPinDirection, rowOrNone: number | undefined): BlueprintPoint {
    const x = direction === "in" ? box.left : box.left + box.width;
    return {x, y: rowOrNone === undefined ? box.top + box.header * HEADER_MIDDLE : box.top + box.header + (rowOrNone + ROW_MIDDLE) * box.row};
}

export function pinEndAnchor(layout: BlueprintGraphLayout, boxes: BlueprintNodeBoxes, reference: string, direction: BlueprintReportPinDirection): BlueprintPoint | undefined {
    const end = pinEndOf(reference);
    const box = boxes.get(end.nodeId);
    return box === undefined ? undefined : pinAnchorIn(box, direction, pinLayoutOf(layout.byId.get(end.nodeId), end.pin, direction)?.row);
}

export function uiWireOf(from: BlueprintPoint, to: BlueprintPoint, view: BlueprintView): BlueprintPolyline {
    const points = wirePoints(view.toGraph(from), view.toGraph(to), WIRE_DRAW_SAMPLES);
    const shown = points.xs.map((x, index) => view.toUi({x, y: points.ys[index]}));
    return {xs: shown.map(point => point.x), ys: shown.map(point => point.y)};
}
