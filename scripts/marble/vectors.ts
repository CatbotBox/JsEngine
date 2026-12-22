import type {Point3} from "./meshWriter";

const X = 0;
const Y = 1;
const Z = 2;

function difference(a: Point3, b: Point3): Point3 {
    return [a[X] - b[X], a[Y] - b[Y], a[Z] - b[Z]];
}

export function dot(a: Point3, b: Point3): number {
    return a[X] * b[X] + a[Y] * b[Y] + a[Z] * b[Z];
}

export function unit(v: Point3): Point3 {
    const length = Math.hypot(...v);
    return [v[X] / length, v[Y] / length, v[Z] / length];
}

export function normalOf(a: Point3, b: Point3, c: Point3): Point3 {
    const p = difference(b, a), q = difference(c, a);
    return unit([p[Y] * q[Z] - p[Z] * q[Y], p[Z] * q[X] - p[X] * q[Z], p[X] * q[Y] - p[Y] * q[X]]);
}
