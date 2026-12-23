export type Point = readonly [number, number];
export type Shape = (x: number, y: number) => number;

const SEGMENT_START = 0;
const SEGMENT_END = 1;

function clamped(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

function distanceToSegment(x: number, y: number, [ax, ay]: Point, [bx, by]: Point): number {
    const dx = bx - ax, dy = by - ay, lengthSquared = dx * dx + dy * dy;
    const along = lengthSquared === 0 ? SEGMENT_START : clamped(((x - ax) * dx + (y - ay) * dy) / lengthSquared, SEGMENT_START, SEGMENT_END);
    return Math.hypot(x - ax - dx * along, y - ay - dy * along);
}

export function circle(centreX: number, centreY: number, radius: number): Shape {
    return (x, y) => Math.hypot(x - centreX, y - centreY) - radius;
}

export function ellipse(centreX: number, centreY: number, radiusX: number, radiusY: number): Shape {
    return (x, y) => (Math.hypot((x - centreX) / radiusX, (y - centreY) / radiusY) - 1) * Math.min(radiusX, radiusY);
}

export function capsule(from: Point, to: Point, radius: number): Shape {
    return (x, y) => distanceToSegment(x, y, from, to) - radius;
}

export function polygon(points: readonly Point[]): Shape {
    return (x, y) => {
        let nearest = Number.POSITIVE_INFINITY, inside = false;
        for (let i = 0, previous = points.length - 1; i < points.length; previous = i++) {
            const [ax, ay] = points[i], [bx, by] = points[previous];
            nearest = Math.min(nearest, distanceToSegment(x, y, points[i], points[previous]));
            if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
        }
        return inside ? -nearest : nearest;
    };
}

export function ring(centreX: number, centreY: number, radius: number, thickness: number): Shape {
    return (x, y) => Math.abs(Math.hypot(x - centreX, y - centreY) - radius) - thickness;
}

export function bothSides(shape: Shape): Shape {
    return (x, y) => shape(x, Math.abs(y));
}

export function union(...shapes: readonly Shape[]): Shape {
    return (x, y) => Math.min(...shapes.map(shape => shape(x, y)));
}

export function without(shape: Shape, hole: Shape): Shape {
    return (x, y) => Math.max(shape(x, y), -hole(x, y));
}

export function turned(shape: Shape, radians: number, pivot: Point = [0, 0]): Shape {
    const cos = Math.cos(radians), sin = Math.sin(radians), [px, py] = pivot;
    return (x, y) => shape(px + (x - px) * cos + (y - py) * sin, py - (x - px) * sin + (y - py) * cos);
}
