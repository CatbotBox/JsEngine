export interface BlueprintPoint {
    readonly x: number;
    readonly y: number;
}

export interface BlueprintSize {
    readonly width: number;
    readonly height: number;
}

export interface BlueprintRect extends BlueprintPoint, BlueprintSize {
}

export interface BlueprintCanvasScale {
    readonly x: number;
    readonly y: number;
}

export interface BlueprintPolyline {
    readonly xs: readonly number[];
    readonly ys: readonly number[];
}

const NO_LENGTH = 0;
const SEGMENT_START = 0;
const SEGMENT_END = 1;

export function rectBetween(a: BlueprintPoint, b: BlueprintPoint): BlueprintRect {
    return {x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y)};
}

export function rectContains(rect: BlueprintRect, point: BlueprintPoint): boolean {
    return point.x >= rect.x && point.x <= rect.x + rect.width && point.y >= rect.y && point.y <= rect.y + rect.height;
}

export function rectsIntersect(a: BlueprintRect, b: BlueprintRect): boolean {
    return a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;
}

export function boundsOf(rects: readonly BlueprintRect[]): BlueprintRect | undefined {
    if (rects.length === 0) return undefined;
    const left = Math.min(...rects.map(rect => rect.x)), top = Math.min(...rects.map(rect => rect.y));
    const right = Math.max(...rects.map(rect => rect.x + rect.width)), bottom = Math.max(...rects.map(rect => rect.y + rect.height));
    return {x: left, y: top, width: right - left, height: bottom - top};
}

export function scaledDistance(scale: BlueprintCanvasScale, a: BlueprintPoint, b: BlueprintPoint): number {
    return Math.hypot((a.x - b.x) * scale.x, (a.y - b.y) * scale.y);
}

export function scaledSegmentDistance(scale: BlueprintCanvasScale, point: BlueprintPoint, from: BlueprintPoint, to: BlueprintPoint): number {
    const dx = (to.x - from.x) * scale.x, dy = (to.y - from.y) * scale.y;
    const px = (point.x - from.x) * scale.x, py = (point.y - from.y) * scale.y;
    const lengthSquared = dx * dx + dy * dy;
    const along = lengthSquared === NO_LENGTH ? SEGMENT_START : Math.min(SEGMENT_END, Math.max(SEGMENT_START, (px * dx + py * dy) / lengthSquared));
    return Math.hypot(px - along * dx, py - along * dy);
}

export function polylineDistance(scale: BlueprintCanvasScale, point: BlueprintPoint, line: BlueprintPolyline): number {
    let nearest = Number.POSITIVE_INFINITY;
    for (let index = 1; index < line.xs.length; index++) {
        const from = {x: line.xs[index - 1], y: line.ys[index - 1]}, to = {x: line.xs[index], y: line.ys[index]};
        nearest = Math.min(nearest, scaledSegmentDistance(scale, point, from, to));
    }
    return nearest;
}
