export type ArtPoint = readonly [x: number, y: number];

export type ArtShape =
    | {readonly kind: "box", readonly x: number, readonly y: number, readonly halfX: number, readonly halfY: number, readonly round?: number}
    | {readonly kind: "disc", readonly x: number, readonly y: number, readonly radius: number}
    | {readonly kind: "ring", readonly x: number, readonly y: number, readonly radius: number, readonly halfWidth: number}
    | {readonly kind: "line", readonly from: ArtPoint, readonly to: ArtPoint, readonly radius: number}
    | {readonly kind: "polygon", readonly points: readonly ArtPoint[], readonly round?: number};

const SHARP = 0;
const NO_LENGTH = 0;
const START = 0;
const END = 1;
const INSIDE = -1;
const OUTSIDE = 1;

function boxDistance(x: number, y: number, halfX: number, halfY: number, round: number): number {
    const outX = Math.abs(x) - halfX + round, outY = Math.abs(y) - halfY + round;
    if (outX <= 0 || outY <= 0) return Math.max(outX, outY) - round;
    return Math.sqrt(outX * outX + outY * outY) - round;
}

function segmentDistanceSquared(x: number, y: number, from: ArtPoint, to: ArtPoint): number {
    const alongX = to[0] - from[0], alongY = to[1] - from[1], lengthSquared = alongX * alongX + alongY * alongY;
    const along = lengthSquared === NO_LENGTH ? START : Math.max(START, Math.min(END, ((x - from[0]) * alongX + (y - from[1]) * alongY) / lengthSquared));
    const awayX = x - from[0] - alongX * along, awayY = y - from[1] - alongY * along;
    return awayX * awayX + awayY * awayY;
}

function polygonDistance(x: number, y: number, points: readonly ArtPoint[]): number {
    let nearest = Number.POSITIVE_INFINITY, side = OUTSIDE;
    for (let index = 0, previous = points.length - 1; index < points.length; previous = index++) {
        const a = points[index], b = points[previous];
        nearest = Math.min(nearest, segmentDistanceSquared(x, y, a, b));
        if (a[1] > y !== b[1] > y && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) side = -side;
    }
    return Math.sqrt(nearest) * (side === OUTSIDE ? OUTSIDE : INSIDE);
}

export function distanceTo(shape: ArtShape, x: number, y: number): number {
    switch (shape.kind) {
        case "box": return boxDistance(x - shape.x, y - shape.y, shape.halfX, shape.halfY, shape.round ?? SHARP);
        case "disc": return Math.sqrt((x - shape.x) ** 2 + (y - shape.y) ** 2) - shape.radius;
        case "ring": return Math.abs(Math.sqrt((x - shape.x) ** 2 + (y - shape.y) ** 2) - shape.radius) - shape.halfWidth;
        case "line": return Math.sqrt(segmentDistanceSquared(x, y, shape.from, shape.to)) - shape.radius;
        case "polygon": return polygonDistance(x, y, shape.points) - (shape.round ?? SHARP);
    }
}

export function reachOf(shape: ArtShape): number {
    switch (shape.kind) {
        case "box": return Math.hypot(shape.halfX, shape.halfY);
        case "disc": return shape.radius;
        case "ring": return shape.radius + shape.halfWidth;
        case "line": return Math.hypot(shape.to[0] - shape.from[0], shape.to[1] - shape.from[1]) / 2 + shape.radius;
        case "polygon": {
            const centre = centreOf(shape);
            return Math.max(...shape.points.map(point => Math.hypot(point[0] - centre[0], point[1] - centre[1]))) + (shape.round ?? SHARP);
        }
    }
}

export function depthOf(shape: ArtShape): number {
    switch (shape.kind) {
        case "box": return Math.min(shape.halfX, shape.halfY);
        case "disc":
        case "line": return shape.radius;
        case "ring": return shape.halfWidth;
        case "polygon": return Math.max(SHARP, -distanceTo(shape, ...centreOf(shape)));
    }
}

export function centreOf(shape: ArtShape): ArtPoint {
    switch (shape.kind) {
        case "box":
        case "disc":
        case "ring": return [shape.x, shape.y];
        case "line": return [(shape.from[0] + shape.to[0]) / 2, (shape.from[1] + shape.to[1]) / 2];
        case "polygon": {
            const xs = shape.points.map(point => point[0]), ys = shape.points.map(point => point[1]);
            return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
        }
    }
}
