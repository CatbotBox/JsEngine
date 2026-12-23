import type {TextColor} from "@jsengine/engine/rendering";
import type {UiLines} from "@jsengine/engine/ui/lines";
import {HALF} from "@jsengine/engine/math";
import {COLUMN_PX, HAIRLINE_PX, ROW_PX} from "./readerMetrics";
import type {NodeSize} from "./uiNodes";

export interface CornerColours {
    readonly outside: TextColor;
    readonly edge: TextColor;
}

export interface MaskedCorners {
    readonly radiusPx: number;
    readonly atTop: boolean;
    readonly atBottom: boolean;
}

interface Corner {
    readonly x: number;
    readonly y: number;
    readonly right: number;
    readonly down: number;
}

const QUARTER_TURN = Math.PI / 2;
const STEPS_PER_CORNER = 6;
const FROM_SIDE = "fromSide";
const TO_SIDE = "toSide";
const TOWARDS_START = -1;
const TOWARDS_END = 1;

function quarterInto(xs: number[], ys: number[], {x, y, right, down}: Corner, radiusPx: number, way: typeof FROM_SIDE | typeof TO_SIDE): void {
    for (let step = 0; step <= STEPS_PER_CORNER; step++) {
        const turned = (way === TO_SIDE ? STEPS_PER_CORNER - step : step) / STEPS_PER_CORNER * QUARTER_TURN;
        xs.push(x + right * (1 - Math.cos(turned)) * radiusPx / COLUMN_PX);
        ys.push(y + down * (1 - Math.sin(turned)) * radiusPx / ROW_PX);
    }
}

export function drawRoundedFrame(lines: UiLines, {columns, rows}: NodeSize, insetPx: number, radiusPx: number, colour: TextColor, thickness: number): void {
    const left = insetPx / COLUMN_PX, top = insetPx / ROW_PX, right = columns - left, bottom = rows - top, xs: number[] = [], ys: number[] = [];
    quarterInto(xs, ys, {x: left, y: top, right: TOWARDS_END, down: TOWARDS_END}, radiusPx, FROM_SIDE);
    quarterInto(xs, ys, {x: right, y: top, right: TOWARDS_START, down: TOWARDS_END}, radiusPx, TO_SIDE);
    quarterInto(xs, ys, {x: right, y: bottom, right: TOWARDS_START, down: TOWARDS_START}, radiusPx, FROM_SIDE);
    quarterInto(xs, ys, {x: left, y: bottom, right: TOWARDS_END, down: TOWARDS_START}, radiusPx, TO_SIDE);
    lines.polyline([...xs, xs[0]], [...ys, ys[0]], colour, thickness);
}

function maskCorner(lines: UiLines, corner: Corner, radiusPx: number, {outside, edge}: CornerColours): void {
    const xs: number[] = [], ys: number[] = [];
    for (let row = HAIRLINE_PX * HALF; row < radiusPx; row += HAIRLINE_PX) {
        const across = radiusPx - Math.sqrt(radiusPx ** 2 - (radiusPx - row) ** 2), y = corner.y + corner.down * row / ROW_PX;
        lines.line(corner.x, y, corner.x + corner.right * across / COLUMN_PX, y, outside, HAIRLINE_PX);
    }
    const {x, y, right, down} = corner, outwardPx = HAIRLINE_PX * HALF;
    quarterInto(xs, ys, {x: x - right * outwardPx / COLUMN_PX, y: y - down * outwardPx / ROW_PX, right, down}, radiusPx + outwardPx, FROM_SIDE);
    lines.polyline(xs, ys, edge, HAIRLINE_PX);
}

export function maskCorners(lines: UiLines, {columns, rows}: NodeSize, {radiusPx, atTop, atBottom}: MaskedCorners, colours: CornerColours): void {
    if (atTop) {
        maskCorner(lines, {x: 0, y: 0, right: TOWARDS_END, down: TOWARDS_END}, radiusPx, colours);
        maskCorner(lines, {x: columns, y: 0, right: TOWARDS_START, down: TOWARDS_END}, radiusPx, colours);
    }
    if (atBottom) {
        maskCorner(lines, {x: 0, y: rows, right: TOWARDS_END, down: TOWARDS_START}, radiusPx, colours);
        maskCorner(lines, {x: columns, y: rows, right: TOWARDS_START, down: TOWARDS_START}, radiusPx, colours);
    }
}
