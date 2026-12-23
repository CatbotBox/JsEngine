export type Point = readonly [x: number, y: number];

export interface Shape {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
    readonly covers: (x: number, y: number) => boolean;
}

const SQUARE_CORNERS = 0;

export function box(left: number, top: number, width: number, height: number, cornerRadius = SQUARE_CORNERS): Shape {
    const right = left + width, bottom = top + height;
    const covers = (x: number, y: number): boolean => {
        const outX = Math.max(left + cornerRadius - x, x - right + cornerRadius, 0);
        const outY = Math.max(top + cornerRadius - y, y - bottom + cornerRadius, 0);
        return Math.hypot(outX, outY) <= cornerRadius;
    };
    return {left, top, right, bottom, covers};
}

export function disc(centreX: number, centreY: number, radius: number): Shape {
    return {
        left: centreX - radius,
        top: centreY - radius,
        right: centreX + radius,
        bottom: centreY + radius,
        covers: (x, y) => Math.hypot(x - centreX, y - centreY) <= radius,
    };
}

function boundsOf(points: readonly Point[], margin: number): Omit<Shape, "covers"> {
    const xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
    return {left: Math.min(...xs) - margin, top: Math.min(...ys) - margin, right: Math.max(...xs) + margin, bottom: Math.max(...ys) + margin};
}

function distanceToSegment(x: number, y: number, [ax, ay]: Point, [bx, by]: Point): number {
    const alongX = bx - ax, alongY = by - ay;
    const along = Math.max(0, Math.min(1, ((x - ax) * alongX + (y - ay) * alongY) / (alongX * alongX + alongY * alongY)));
    return Math.hypot(x - ax - along * alongX, y - ay - along * alongY);
}

export function stroke(thickness: number, ...points: readonly Point[]): Shape {
    const reach = thickness / 2;
    const segments = points.slice(1).map((to, index) => ({from: points[index], to, bounds: boundsOf([points[index], to], reach)}));
    return {
        ...boundsOf(points, reach),
        covers: (x, y) => {
            for (const {from, to, bounds} of segments) {
                if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) continue;
                if (distanceToSegment(x, y, from, to) <= reach) return true;
            }
            return false;
        },
    };
}

export function polygon(...corners: readonly Point[]): Shape {
    return {
        ...boundsOf(corners, 0),
        covers: (x, y) => corners.reduce((inside, [ax, ay], index) => {
            const [bx, by] = corners[(index + 1) % corners.length];
            return (ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay) ? !inside : inside;
        }, false),
    };
}

export function moved(shape: Shape, byX: number, byY: number): Shape {
    return {
        left: shape.left + byX,
        top: shape.top + byY,
        right: shape.right + byX,
        bottom: shape.bottom + byY,
        covers: (x, y) => shape.covers(x - byX, y - byY),
    };
}

const CURVE_STEPS = 6;

function curvedCoordinate(before: number, from: number, to: number, after: number, t: number): number {
    const straight = to - before, bend = 2 * before - 5 * from + 4 * to - after, twist = 3 * (from - to) + after - before;
    return from + t * (straight + t * (bend + t * twist)) / 2;
}

export function curveThrough(...points: readonly Point[]): readonly Point[] {
    const last = points.length - 1;
    const pieces = points.slice(0, last).flatMap((from, index) => {
        const before = points[Math.max(0, index - 1)], to = points[index + 1], after = points[Math.min(last, index + 2)];
        return Array.from({length: CURVE_STEPS}, (_, step): Point => {
            const t = step / CURVE_STEPS;
            return [curvedCoordinate(before[0], from[0], to[0], after[0], t), curvedCoordinate(before[1], from[1], to[1], after[1], t)];
        });
    });
    return [...pieces, points[last]];
}
