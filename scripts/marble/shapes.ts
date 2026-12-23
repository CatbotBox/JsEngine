import type {Point3} from "./meshWriter";
import type {PaintedMesh} from "./paintedMesh";
import {normalOf, unit} from "./vectors";

export type FloorPoint = readonly [x: number, z: number];
export type ProfilePoint = readonly [radius: number, y: number];

export interface Band {
    readonly paint: string;
    readonly inner: ProfilePoint;
    readonly outer: ProfilePoint;
    readonly innerNormal?: ProfilePoint;
    readonly outerNormal?: ProfilePoint;
}

export interface Block {
    readonly low: Point3;
    readonly high: Point3;
    readonly bevel: number;
    readonly top: string;
    readonly side: string;
    readonly edge?: string;
}

const TWO_PI = 2 * Math.PI;
const QUARTER_TURN = Math.PI / 2;
const AXIS = 0;
const TRIANGLE_CORNERS = 3;
export const UP: Point3 = [0, 1, 0];

export function aroundAxis(radius: number, y: number, turn: number): Point3 {
    return [radius * Math.cos(TWO_PI * turn), y, radius * Math.sin(TWO_PI * turn)];
}

export function turned(mesh: PaintedMesh, segments: number, bands: readonly Band[], centre: FloorPoint = [0, 0]): void {
    const place = ([radius, y]: ProfilePoint, turn: number): Point3 => {
        const [x, height, z] = aroundAxis(radius, y, turn);
        return [x + centre[0], height, z + centre[1]];
    };
    for (const {paint, inner, outer, innerNormal, outerNormal} of bands) {
        const slope: ProfilePoint = [inner[1] - outer[1], outer[0] - inner[0]], normalAt = ([out, up]: ProfilePoint, turn: number) => unit(aroundAxis(out, up, turn));
        for (let segment = 0; segment < segments; segment++) {
            const here = segment / segments, next = (segment + 1) / segments;
            const corners = [
                {point: place(inner, here), normal: normalAt(innerNormal ?? slope, here)},
                {point: place(outer, here), normal: normalAt(outerNormal ?? slope, here)},
                {point: place(outer, next), normal: normalAt(outerNormal ?? slope, next)},
                {point: place(inner, next), normal: normalAt(innerNormal ?? slope, next)},
            ];
            mesh.face(paint, inner[0] === AXIS ? corners.slice(0, TRIANGLE_CORNERS) : corners);
        }
    }
}

export function domeBands(paint: string, top: ProfilePoint, rim: ProfilePoint, steps: number): Band[] {
    const across = rim[0] - top[0], drop = top[1] - rim[1];
    const at = (step: number): ProfilePoint => [top[0] + across * Math.sin(QUARTER_TURN * step / steps), rim[1] + drop * Math.cos(QUARTER_TURN * step / steps)];
    const normal = (step: number): ProfilePoint => [drop * Math.sin(QUARTER_TURN * step / steps), across * Math.cos(QUARTER_TURN * step / steps)];
    return Array.from({length: steps}, (_, step) => ({paint, inner: at(step), outer: at(step + 1), innerNormal: normal(step), outerNormal: normal(step + 1)}));
}

export function inlay(mesh: PaintedMesh, paint: string, y: number, outline: readonly FloorPoint[]): void {
    mesh.flat(paint, UP, outline.map(([x, z]) => [x, y, z]));
}

export function rectangle(low: FloorPoint, high: FloorPoint): FloorPoint[] {
    return [[low[0], low[1]], [high[0], low[1]], [high[0], high[1]], [low[0], high[1]]];
}

export function block(mesh: PaintedMesh, {low, high, bevel, top, side, edge = top}: Block): void {
    const outer = rectangle([low[0], low[2]], [high[0], high[2]]), inner = rectangle([low[0] + bevel, low[2] + bevel], [high[0] - bevel, high[2] - bevel]);
    const middle: Point3 = [(low[0] + high[0]) / 2, high[1], (low[2] + high[2]) / 2], shoulder = high[1] - bevel;
    inlay(mesh, top, high[1], inner);
    outer.forEach(([x, z], index) => {
        const next = (index + 1) % outer.length, [nextX, nextZ] = outer[next], out: Point3 = [(x + nextX) / 2 - middle[0], 0, (z + nextZ) / 2 - middle[2]];
        const slope: Point3[] = [[x, shoulder, z], [nextX, shoulder, nextZ], [inner[next][0], high[1], inner[next][1]], [inner[index][0], high[1], inner[index][1]]];
        if (bevel > 0) mesh.flat(edge, normalOf(slope[0], slope[1], slope[2])[1] > 0 ? normalOf(slope[0], slope[1], slope[2]) : normalOf(slope[2], slope[1], slope[0]), slope);
        if (shoulder > low[1]) mesh.flat(side, out, [[x, low[1], z], [nextX, low[1], nextZ], [nextX, shoulder, nextZ], [x, shoulder, z]]);
    });
}
