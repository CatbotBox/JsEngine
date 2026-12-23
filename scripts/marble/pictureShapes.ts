import type {DistanceField, Point} from "./pictureCanvas";

const HALF_TURN_RAD = Math.PI;
const SLOPE_STEP = 0.004;
const LIGHT_X = -0.45;
const LIGHT_Y = -0.89;
const INSIDE = 0;
const FLAT = 0;
const KITE_OVERLAP = 0.006;
const START = 0;
const END = 1;
const QUARTER_TURN_SHARE = 0.5;
const BOWL_STEPS = 14;
const STAR_TIPS = 5;
const POINTS_PER_TIP = 2;

export function segment(from: Point, to: Point, halfWidth: number): DistanceField {
    const alongX = to[0] - from[0], alongY = to[1] - from[1], squared = alongX * alongX + alongY * alongY;
    return (x, y) => {
        const reach = Math.max(START, Math.min(END, ((x - from[0]) * alongX + (y - from[1]) * alongY) / squared));
        return Math.hypot(x - from[0] - alongX * reach, y - from[1] - alongY * reach) - halfWidth;
    };
}

export function stroke(points: readonly Point[], halfWidth: number): DistanceField {
    return union(points.slice(1).map((point, index) => segment(points[index], point, halfWidth)));
}

export function rightBowl(left: number, centreY: number, straight: number, radius: number): readonly Point[] {
    const points: Point[] = [[left, centreY - radius]];
    for (let step = 0; step <= BOWL_STEPS; step++) {
        const angle = HALF_TURN_RAD * (step / BOWL_STEPS - QUARTER_TURN_SHARE);
        points.push([left + straight + Math.cos(angle) * radius, centreY + Math.sin(angle) * radius]);
    }
    return [...points, [left, centreY + radius]];
}

export function union(shapes: readonly DistanceField[]): DistanceField {
    return (x, y) => {
        let nearest = Number.POSITIVE_INFINITY;
        for (let i = 0; i < shapes.length; i++) nearest = Math.min(nearest, shapes[i](x, y));
        return nearest;
    };
}

export function circle(centre: Point, radius: number): DistanceField {
    return (x, y) => Math.hypot(x - centre[0], y - centre[1]) - radius;
}

export function roundedBox(centre: Point, halfWidth: number, halfHeight: number, radius: number): DistanceField {
    return (x, y) => {
        const dx = Math.abs(x - centre[0]) - halfWidth + radius, dy = Math.abs(y - centre[1]) - halfHeight + radius;
        return Math.hypot(Math.max(dx, INSIDE), Math.max(dy, INSIDE)) + Math.min(Math.max(dx, dy), INSIDE) - radius;
    };
}

function windingOf(points: readonly Point[]): number {
    let doubleArea = 0;
    for (let i = 0; i < points.length; i++) {
        const from = points[i], to = points[(i + 1) % points.length];
        doubleArea += from[0] * to[1] - to[0] * from[1];
    }
    return Math.sign(doubleArea);
}

export function convex(points: readonly Point[]): DistanceField {
    const winding = windingOf(points);
    return (x, y) => {
        let farthest = Number.NEGATIVE_INFINITY;
        for (let i = 0; i < points.length; i++) {
            const from = points[i], to = points[(i + 1) % points.length], alongX = to[0] - from[0], alongY = to[1] - from[1];
            farthest = Math.max(farthest, winding * ((x - from[0]) * alongY - (y - from[1]) * alongX) / Math.hypot(alongX, alongY));
        }
        return farthest;
    };
}

export function starPoints(centre: Point, outer: number, inner: number): readonly Point[] {
    const points: Point[] = [];
    for (let i = 0; i < STAR_TIPS * POINTS_PER_TIP; i++) {
        const angle = HALF_TURN_RAD * (i / STAR_TIPS - QUARTER_TURN_SHARE), radius = i % POINTS_PER_TIP === START ? outer : inner;
        points.push([centre[0] + Math.cos(angle) * radius, centre[1] + Math.sin(angle) * radius]);
    }
    return points;
}

export function star(centre: Point, outer: number, inner: number): DistanceField {
    const points = starPoints(centre, outer, inner), kites: DistanceField[] = [];
    for (let tip = 0; tip < points.length; tip += POINTS_PER_TIP) kites.push(grown(convex([centre, points[(tip + points.length - 1) % points.length], points[tip], points[tip + 1]]), KITE_OVERLAP));
    return union(kites);
}

export function grown(shape: DistanceField, by: number): DistanceField {
    return (x, y) => shape(x, y) - by;
}

export function moved(shape: DistanceField, byX: number, byY: number): DistanceField {
    return (x, y) => shape(x - byX, y - byY);
}

export function lightOn(shape: DistanceField, x: number, y: number): number {
    const slopeX = shape(x + SLOPE_STEP, y) - shape(x - SLOPE_STEP, y), slopeY = shape(x, y + SLOPE_STEP) - shape(x, y - SLOPE_STEP);
    const length = Math.hypot(slopeX, slopeY);
    return length === FLAT ? FLAT : (slopeX * LIGHT_X + slopeY * LIGHT_Y) / length;
}
