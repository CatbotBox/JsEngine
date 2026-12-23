import type {Point3} from "../meshWriter";
import {PaintedMesh} from "../paintedMesh";
import type {Paint} from "../paintedMesh";
import {aroundAxis, turned, UP} from "../shapes";
import {unit} from "../vectors";

const FACETS = 8;
const HALF_STEP = 0.5;
const TABLE = {radius: 0.52, y: 0.62};
const KITE = {radius: 0.8, y: 0.46};
const GIRDLE = {radius: 1, y: 0.16};
const CULET: Point3 = [0, -1.1, 0];
const EVEN = 2;
const CUT = {gloss: 0.7, shininess: 70} as const;
const JEWEL_PAINTS = {
    table: {color: "#ff9ae6", glow: 0.1, ...CUT},
    star: {color: "#fb62d6", glow: 0.1, ...CUT},
    kiteLight: {color: "#f03cc6", glow: 0.1, ...CUT},
    kiteDark: {color: "#bf1f9c", glow: 0.1, ...CUT},
    beltLight: {color: "#ff86e2", glow: 0.1, ...CUT},
    beltDark: {color: "#8d1076", glow: 0.1, ...CUT},
    pavilionLight: {color: "#c0249c", glow: 0.1, ...CUT},
    pavilionDark: {color: "#74105f", glow: 0.1, ...CUT},
} satisfies Record<string, Paint>;

const HALO_SEGMENTS = 28;
const HALO = {inner: 0.8, outer: 1};

function ring({radius, y}: {readonly radius: number; readonly y: number}, step: number): Point3 {
    return aroundAxis(radius, y, step / FACETS);
}

export function jewelMesh(): PaintedMesh {
    const mesh = new PaintedMesh("Jewel", JEWEL_PAINTS);
    const facet = (paint: keyof typeof JEWEL_PAINTS, points: readonly Point3[]) => {
        const middle = points.reduce<Point3>((sum, [x, y, z]) => [sum[0] + x, sum[1] + y, sum[2] + z], [0, 0, 0]);
        mesh.flat(paint, unit(middle), points);
    };
    mesh.flat("table", UP, Array.from({length: FACETS}, (_, step) => ring(TABLE, step)));
    for (let step = 0; step < FACETS; step++) {
        const light = step % EVEN === 0, next = step + 1, middle = step + HALF_STEP;
        facet("star", [ring(TABLE, step), ring(TABLE, next), ring(KITE, middle)]);
        facet(light ? "kiteLight" : "kiteDark", [ring(TABLE, step), ring(KITE, step - HALF_STEP), ring(GIRDLE, step), ring(KITE, middle)]);
        facet("beltLight", [ring(KITE, middle), ring(GIRDLE, step), ring(GIRDLE, middle)]);
        facet("beltDark", [ring(KITE, middle), ring(GIRDLE, middle), ring(GIRDLE, next)]);
        facet(light ? "pavilionLight" : "pavilionDark", [CULET, ring(GIRDLE, step), ring(GIRDLE, middle)]);
        facet(light ? "pavilionDark" : "pavilionLight", [CULET, ring(GIRDLE, middle), ring(GIRDLE, next)]);
    }
    return mesh;
}

export function haloMesh(): PaintedMesh {
    const mesh = new PaintedMesh("Halo", {halo: {color: "#ffffff", glow: 0.4}});
    turned(mesh, HALO_SEGMENTS, [{paint: "halo", inner: [HALO.inner, 0], outer: [HALO.outer, 0]}]);
    return mesh;
}
