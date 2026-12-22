import type {Point3} from "../meshWriter";
import {PaintedMesh} from "../paintedMesh";
import type {Paint} from "../paintedMesh";
import {block, domeBands, inlay, turned} from "../shapes";
import {HAZARD, METAL} from "./paints";
import {diagonalStripes} from "./stripes";
import {addBolt} from "./trimParts";

const PAINTS = {...METAL, ...HAZARD};
const ARM = {halfHeight: 0.22, halfDepth: 0.2, bevel: 0.03};
const STRIPE_HALVES = [["hazardYellow", 0, 0.5], ["hazardBlack", 0.5, 1]] as const;
const END = {length: 0.2, bevel: 0.05, band: 0.05, bandDepth: 0.004};
const HUB_SCALE: Point3 = [0.32, 0.35, 0.32];
const HUB = {half: 0.32, low: -0.35, shoulder: 0.2, bevel: 0.05, bolt: 0.24};
const TURRET = {segments: 14, foot: 0.215, rim: 0.19, top: 0.33, inner: 0.13};
const LAMP = {segments: 10, radius: 0.115, y: 0, height: 0.07, steps: 2};
const ARC = {inner: -0.035, outer: 0.035, halfTurn: 0.17, headHalfWidth: 0.084};

export function armStripeMesh(): PaintedMesh {
    const mesh = new PaintedMesh("ArmStripe", PAINTS), {halfHeight: y, halfDepth: z, bevel} = ARM, shoulder = y - bevel, inner = z - bevel;
    const strips: readonly {readonly out: Point3; readonly place: (along: number, across: number) => Point3}[] = [
        {out: [0, 1, 0], place: (along, across) => [along, y, -inner + 2 * inner * across]},
        {out: [0, 0, -1], place: (along, across) => [along, -y + (y + shoulder) * across, -z]},
        {out: [0, 0, 1], place: (along, across) => [along, shoulder - (y + shoulder) * across, z]},
    ];
    for (const {out, place} of strips) {
        for (const {first, outline} of diagonalStripes()) mesh.flat(first ? "hazardYellow" : "hazardBlack", out, outline.map(([along, across]) => place(along, across)));
    }
    for (const side of [-1, 1]) {
        for (const [paint, from, to] of STRIPE_HALVES) {
            mesh.flat(paint, [0, 1, side], [[from, y, side * inner], [to, y, side * inner], [to, shoulder, side * z], [from, shoulder, side * z]]);
        }
    }
    return mesh;
}

export function armEndMesh(): PaintedMesh {
    const mesh = new PaintedMesh("ArmEnd", PAINTS), {halfHeight: y, halfDepth: z} = ARM;
    block(mesh, {low: [0, -y, -z], high: [END.length, y, z], bevel: END.bevel, top: "steel", side: "steelSide", edge: "steelEdge"});
    inlay(mesh, "hazardYellow", y + END.bandDepth, [[END.bevel, -z + END.bevel], [END.bevel + END.band, -z + END.bevel], [END.bevel + END.band, z - END.bevel], [END.bevel, z - END.bevel]]);
    return mesh;
}

export function hubMesh(): PaintedMesh {
    const mesh = new PaintedMesh("Hub", PAINTS, HUB_SCALE), {half, low, shoulder, bevel, bolt} = HUB, {foot, rim, top, inner} = TURRET;
    block(mesh, {low: [-half, low, -half], high: [half, shoulder, half], bevel, top: "dark", side: "dark", edge: "darkEdge"});
    turned(mesh, TURRET.segments, [
        {paint: "steelEdge", inner: [inner, top], outer: [rim, top]},
        {paint: "steel", inner: [rim, top], outer: [foot, top - bevel]},
        {paint: "steelSide", inner: [foot, top - bevel], outer: [foot, shoulder]},
        {paint: "well", inner: [0, top - bevel / 2], outer: [inner, top - bevel / 2]},
    ]);
    for (const x of [-bolt, bolt]) for (const z of [-bolt, bolt]) addBolt(mesh, x, z, shoulder);
    return mesh;
}

export function lampMesh(): PaintedMesh {
    const mesh = new PaintedMesh("Lamp", {lamp: {color: "#ffffff", glow: 0.5, gloss: 0.6} satisfies Paint});
    turned(mesh, LAMP.segments, domeBands("lamp", [0, LAMP.height], [LAMP.radius, LAMP.y], LAMP.steps));
    return mesh;
}

export function sweepDashMesh(): PaintedMesh {
    const mesh = new PaintedMesh("SweepDash", {dash: {color: "#ffffff", glow: 0.25}}), {inner, outer, halfTurn} = ARC, middle = (inner + outer) / 2;
    inlay(mesh, "dash", 0, [[-halfTurn, inner], [halfTurn / 2, inner], [halfTurn / 2, outer], [-halfTurn, outer]]);
    inlay(mesh, "dash", 0, [[halfTurn / 2, -ARC.headHalfWidth], [halfTurn, middle], [halfTurn / 2, ARC.headHalfWidth]]);
    return mesh;
}
