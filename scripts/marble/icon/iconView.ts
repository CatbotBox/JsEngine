import type {Rgb} from "../boards/surfaceImage";
import type {Point3} from "../meshWriter";
import {dot} from "../vectors";

export interface IconView {
    readonly right: Point3;
    readonly up: Point3;
    readonly toCamera: Point3;
}

export interface IconLight {
    readonly toSun: Point3;
    readonly sun: Rgb;
    readonly ambient: Rgb;
}

const WORLD_UP: Point3 = [0, 1, 0];

export function moved(from: Point3, along: Point3, units: number): Point3 {
    return [from[0] + along[0] * units, from[1] + along[1] * units, from[2] + along[2] * units];
}

export function lengthOf(v: Point3): number {
    return Math.sqrt(dot(v, v));
}

export function normalized(v: Point3): Point3 {
    const length = lengthOf(v);
    return [v[0] / length, v[1] / length, v[2] / length];
}

export function crossed(a: Point3, b: Point3): Point3 {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

export function reflected(direction: Point3, normal: Point3): Point3 {
    return moved(direction, normal, -2 * dot(direction, normal));
}

export function viewFrom(toCamera: Point3): IconView {
    const right = normalized(crossed(WORLD_UP, toCamera));
    return {right, up: crossed(toCamera, right), toCamera};
}

export function lit(color: Rgb, light: Rgb): Rgb {
    return [color[0] * light[0], color[1] * light[1], color[2] * light[2]];
}

export function brightened(color: Rgb, light: Rgb, strength: number): Rgb {
    return [color[0] + light[0] * strength, color[1] + light[1] * strength, color[2] + light[2] * strength];
}
