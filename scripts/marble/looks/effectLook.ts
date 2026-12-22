import {PaintedMesh} from "../paintedMesh";
import type {Paint} from "../paintedMesh";
import {aroundAxis, domeBands, turned, UP} from "../shapes";

const RIPPLE_SEGMENTS = 28;
export const RIPPLE_INNER_RADII: readonly number[] = [0.74, 0.84, 0.91, 0.955];
const GHOST = {segments: 16, steps: 4, band: 0.16};
const SPARK = {points: 4, tip: 0.9, notch: 0.3, peak: 0.25};
const BAND_LIFT = 0.012;
const GHOST_PAINTS = {
    ghostShell: {color: "#cfc0ff", glow: 0.22, gloss: 0.7, shininess: 30},
    ghostBand: {color: "#ffffff", glow: 0.5},
} satisfies Record<string, Paint>;

export function rippleMesh(innerRadius: number): PaintedMesh {
    const mesh = new PaintedMesh("Ripple", {ripple: {color: "#ffffff", glow: 0.15}});
    turned(mesh, RIPPLE_SEGMENTS, [{paint: "ripple", inner: [innerRadius, 0], outer: [1, 0]}]);
    return mesh;
}

export function sparkMesh(): PaintedMesh {
    const mesh = new PaintedMesh("Spark", {spark: {color: "#ffffff", glow: 0.4}}), {points, tip, notch, peak} = SPARK, step = 1 / (2 * points);
    for (let point = 0; point < points; point++) {
        const turn = point / points, outer = aroundAxis(tip, 0, turn);
        for (const side of [-step, step]) mesh.flat("spark", UP, [[0, peak, 0], outer, aroundAxis(notch, 0, turn + side)]);
    }
    return mesh;
}

export function raceGhostLookMesh(): PaintedMesh {
    const mesh = new PaintedMesh("RaceGhostLook", GHOST_PAINTS), {segments, steps, band} = GHOST, edge = Math.sqrt(1 - band * band);
    const upper = domeBands("ghostShell", [0, 1], [1, 0], steps);
    turned(mesh, segments, [
        ...upper,
        {paint: "ghostBand", inner: [edge + BAND_LIFT, band], outer: [1 + BAND_LIFT, 0], innerNormal: [edge, band], outerNormal: [1, 0]},
        {paint: "ghostBand", inner: [1 + BAND_LIFT, 0], outer: [edge + BAND_LIFT, -band], innerNormal: [1, 0], outerNormal: [edge, -band]},
        ...upper.map(({paint, inner, outer, innerNormal, outerNormal}) => ({
            paint,
            inner: [outer[0], -outer[1]] as const,
            outer: [inner[0], -inner[1]] as const,
            innerNormal: [outerNormal![0], -outerNormal![1]] as const,
            outerNormal: [innerNormal![0], -innerNormal![1]] as const,
        })),
    ]);
    return mesh;
}
