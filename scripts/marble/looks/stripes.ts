import type {FloorPoint} from "../shapes";

const CLOSE = 1e-6;
const HALF_PERIOD = 0.5;
const STRIPES_ACROSS_CELL = [0, 1, 2, 3] as const;
const CELL: readonly FloorPoint[] = [[0, 0], [1, 0], [1, 1], [0, 1]];
const EVEN = 2;

function keptSide(points: readonly FloorPoint[], insideOf: (point: FloorPoint) => number): FloorPoint[] {
    return points.flatMap((point, index) => {
        const next = points[(index + 1) % points.length], here = insideOf(point), there = insideOf(next);
        const kept: FloorPoint[] = here >= 0 ? [point] : [];
        if (here * there < 0) kept.push([point[0] + (next[0] - point[0]) * here / (here - there), point[1] + (next[1] - point[1]) * here / (here - there)]);
        return kept;
    });
}

function spreadOf(points: readonly FloorPoint[]): number {
    return points.length === 0 ? 0 : Math.max(...points.map(point => point[0])) - Math.min(...points.map(point => point[0]));
}

export function diagonalStripes(): readonly {readonly first: boolean; readonly outline: readonly FloorPoint[]}[] {
    return STRIPES_ACROSS_CELL.flatMap(stripe => {
        const from = stripe * HALF_PERIOD, along = ([x, across]: FloorPoint) => x - across + 1;
        const outline = keptSide(keptSide(CELL, point => along(point) - from), point => from + HALF_PERIOD - along(point));
        return spreadOf(outline) > CLOSE ? [{first: stripe % EVEN === 0, outline}] : [];
    });
}
