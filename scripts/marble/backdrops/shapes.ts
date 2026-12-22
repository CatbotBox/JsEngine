export type Distance = (x: number, y: number, z: number) => number;

export interface Shape {
    readonly distance: Distance;
    readonly halfX: number;
    readonly halfY: number;
    readonly halfZ: number;
    readonly stepScale: number;
}

const EXACT_STEP = 1;

export function shape(halfX: number, halfY: number, halfZ: number, distance: Distance, stepScale = EXACT_STEP): Shape {
    return {distance, halfX, halfY, halfZ, stepScale};
}

export function length2(x: number, y: number): number {
    return Math.sqrt(x * x + y * y);
}

export function length3(x: number, y: number, z: number): number {
    return Math.sqrt(x * x + y * y + z * z);
}

export function smoothUnion(a: number, b: number, blend: number): number {
    const overlap = Math.max(blend - Math.abs(a - b), 0) / blend;
    return Math.min(a, b) - overlap * overlap * blend / 4;
}

export function boxDistance(x: number, y: number, z: number, halfX: number, halfY: number, halfZ: number, round: number): number {
    const dx = Math.abs(x) - halfX + round, dy = Math.abs(y) - halfY + round, dz = Math.abs(z) - halfZ + round;
    return length3(Math.max(dx, 0), Math.max(dy, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dy, dz), 0) - round;
}

export function slabDistance(planar: number, y: number, halfY: number, round: number): number {
    const inward = planar + round, dy = Math.abs(y) - halfY + round;
    return length2(Math.max(inward, 0), Math.max(dy, 0)) + Math.min(Math.max(inward, dy), 0) - round;
}

export function cylinderDistance(x: number, y: number, z: number, radius: number, halfY: number, round: number): number {
    return slabDistance(length2(x, z) - radius, y, halfY, round);
}

export function torusDistance(x: number, y: number, z: number, radius: number, thickness: number): number {
    return length2(length2(x, z) - radius, y) - thickness;
}

const HEXAGON_SLOPE_X = 0.8660254;
const HEXAGON_SLOPE_Z = 0.5;

export function hexagonDistance(x: number, z: number, radius: number): number {
    const ax = Math.abs(x), az = Math.abs(z);
    return Math.max(ax * HEXAGON_SLOPE_X + az * HEXAGON_SLOPE_Z, az) - radius;
}

export function box(halfX: number, halfY: number, halfZ: number, round: number): Shape {
    return shape(halfX, halfY, halfZ, (x, y, z) => boxDistance(x, y, z, halfX, halfY, halfZ, round));
}

export function cylinder(radius: number, halfY: number, round: number): Shape {
    return shape(radius, halfY, radius, (x, y, z) => cylinderDistance(x, y, z, radius, halfY, round));
}

export function sphere(radius: number): Shape {
    return shape(radius, radius, radius, (x, y, z) => length3(x, y, z) - radius);
}
