import type {BlueprintPoint, BlueprintPolyline} from "./blueprintGeometry";

export const MIN_WIRE_TANGENT_GRAPH_UNITS = 40;
export const WIRE_TANGENT_FRACTION = 0.5;
export const WIRE_DRAW_SAMPLES = 24;
export const MIN_WIRE_SAMPLES = 2;

const CUBIC_INNER_WEIGHT = 3;

export function wirePoints(from: BlueprintPoint, to: BlueprintPoint, samples: number): BlueprintPolyline {
    const count = Math.max(MIN_WIRE_SAMPLES, Math.floor(samples));
    const tangent = Math.max(MIN_WIRE_TANGENT_GRAPH_UNITS, Math.abs(to.x - from.x) * WIRE_TANGENT_FRACTION);
    const fromControl = from.x + tangent, toControl = to.x - tangent;
    const xs: number[] = [], ys: number[] = [];
    const last = count - 1;
    for (let index = 0; index < count; index++) {
        const t = index / last, u = 1 - t;
        const startWeight = u * u * u, fromWeight = CUBIC_INNER_WEIGHT * u * u * t, toWeight = CUBIC_INNER_WEIGHT * u * t * t, endWeight = t * t * t;
        xs.push(startWeight * from.x + fromWeight * fromControl + toWeight * toControl + endWeight * to.x);
        ys.push((startWeight + fromWeight) * from.y + (toWeight + endWeight) * to.y);
    }
    return {xs, ys};
}
