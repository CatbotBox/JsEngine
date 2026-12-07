import {HALF} from "../../math/units";

export type UiCheckboxMark = "none" | "check" | "dash";

const NO_COVERAGE = 0;
const FULL_COVERAGE = 1;
const SEGMENT_START = 0;
const SEGMENT_END = 1;
const MARK_THICKNESS_SHARE = 0.14;
const MIN_MARK_THICKNESS_PX = 1.5;
const CHECK_POINTS: readonly number[] = [0.24, 0.52, 0.42, 0.7, 0.76, 0.32];
const DASH_POINTS: readonly number[] = [0.26, 0.5, 0.74, 0.5];
const NO_POINTS: readonly number[] = [];
const MARK_POINTS: Readonly<Record<UiCheckboxMark, readonly number[]>> = {none: NO_POINTS, check: CHECK_POINTS, dash: DASH_POINTS};
const FLOATS_PER_POINT = 2;
const X_OFFSET = 0;
const Y_OFFSET = 1;

export function edgeCoverage(distancePx: number): number {
    return Math.min(FULL_COVERAGE, Math.max(NO_COVERAGE, HALF - distancePx));
}

export function roundedBoxDistance(x: number, y: number, halfWidthPx: number, halfHeightPx: number, radiusPx: number): number {
    const qx = Math.abs(x) - (halfWidthPx - radiusPx), qy = Math.abs(y) - (halfHeightPx - radiusPx);
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radiusPx;
}

export function roundedSquareDistance(x: number, y: number, halfSizePx: number, radiusPx: number): number {
    return roundedBoxDistance(x, y, halfSizePx, halfSizePx, radiusPx);
}

function segmentDistance(x: number, y: number, ax: number, ay: number, bx: number, by: number): number {
    const dx = bx - ax, dy = by - ay;
    const along = Math.min(SEGMENT_END, Math.max(SEGMENT_START, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - ax - along * dx, y - ay - along * dy);
}

export function markCoverage(mark: UiCheckboxMark, x: number, y: number, sizePx: number): number {
    const points = MARK_POINTS[mark];
    let nearest = Number.POSITIVE_INFINITY;
    for (let start = 0; start + FLOATS_PER_POINT < points.length; start += FLOATS_PER_POINT) {
        const end = start + FLOATS_PER_POINT;
        nearest = Math.min(nearest, segmentDistance(x, y, points[start + X_OFFSET] * sizePx, points[start + Y_OFFSET] * sizePx, points[end + X_OFFSET] * sizePx, points[end + Y_OFFSET] * sizePx));
    }
    return edgeCoverage(nearest - Math.max(MIN_MARK_THICKNESS_PX, sizePx * MARK_THICKNESS_SHARE) * HALF);
}
