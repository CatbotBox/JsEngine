import type {Point3} from "../meshWriter";
import {PaintedMesh} from "../paintedMesh";
import type {Paint} from "../paintedMesh";
import {domeBands, inlay, turned} from "../shapes";
import type {FloorPoint} from "../shapes";
import {CREAM, METAL} from "./paints";

const SEGMENTS = 18;
const HOST_SCALE: Point3 = [0.45, 0.4, 0.45];
const HOST_Y = 0.4;
const RADIUS = 0.45;
const SKIRT = {top: 0.08, shoulder: 0.14};
const COLUMN = {radius: 0.38, top: 0.46};
const RING = {low: 0.4, high: 0.5, bevel: 0.03, inner: 0.37};
const CAP = {rim: 0.4, rimY: 0.5, flat: 0.26, topY: 0.72, steps: 2};
const STAR = {points: 5, tip: 0.235, notch: 0.1, y: 0.73};
const EMBLEM_TURN = 0.25;
const HALF_POINT = 0.5;
const CAP_GLOSS = {gloss: 0.5, shininess: 30} as const;
const BODY_PAINTS = {
    skirt: {color: "#b8b8b8", gloss: 0.3},
    column: {color: "#8a8a8a", glow: 0.1},
} satisfies Record<string, Paint>;
const CAP_PAINTS = {
    ...METAL,
    cream: CREAM,
    cap: {color: "#ee4a34", glow: 0.14, ...CAP_GLOSS},
    capTop: {color: "#c22f1f", glow: 0.14, ...CAP_GLOSS},
} satisfies Record<string, Paint>;

export function bumperBodyMesh(): PaintedMesh {
    const mesh = new PaintedMesh("BumperBody", BODY_PAINTS, HOST_SCALE);
    turned(mesh, SEGMENTS, [
        {paint: "column", inner: [COLUMN.radius, COLUMN.top - HOST_Y], outer: [COLUMN.radius, SKIRT.shoulder - HOST_Y]},
        {paint: "skirt", inner: [COLUMN.radius, SKIRT.shoulder - HOST_Y], outer: [RADIUS, SKIRT.top - HOST_Y]},
        {paint: "skirt", inner: [RADIUS, SKIRT.top - HOST_Y], outer: [RADIUS, -HOST_Y]},
    ]);
    return mesh;
}

function starPoint(corner: number): FloorPoint {
    const radius = Number.isInteger(corner) ? STAR.tip : STAR.notch, azimuth = 2 * Math.PI * (corner / STAR.points + EMBLEM_TURN);
    return [radius * Math.cos(azimuth), radius * Math.sin(azimuth)];
}

export function bumperCapMesh(): PaintedMesh {
    const mesh = new PaintedMesh("BumperCap", CAP_PAINTS), shoulder = RADIUS - RING.bevel;
    turned(mesh, SEGMENTS, [
        {paint: "steelEdge", inner: [RING.inner, RING.high], outer: [shoulder, RING.high]},
        {paint: "steel", inner: [shoulder, RING.high], outer: [RADIUS, RING.high - RING.bevel]},
        {paint: "steelSide", inner: [RADIUS, RING.high - RING.bevel], outer: [RADIUS, RING.low]},
        ...domeBands("cap", [CAP.flat, CAP.topY], [CAP.rim, CAP.rimY], CAP.steps),
        {paint: "capTop", inner: [0, CAP.topY], outer: [CAP.flat, CAP.topY]},
    ]);
    for (let point = 0; point < STAR.points; point++) inlay(mesh, "cream", STAR.y, [[0, 0], starPoint(point - HALF_POINT), starPoint(point), starPoint(point + HALF_POINT)]);
    return mesh;
}
