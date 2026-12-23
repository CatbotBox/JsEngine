import type {Point3} from "../meshWriter";
import {PaintedMesh} from "../paintedMesh";
import type {Paint} from "../paintedMesh";
import {block, inlay, rectangle, turned} from "../shapes";
import type {FloorPoint} from "../shapes";
import {METAL} from "./paints";
import {addBolt} from "./trimParts";

const BOOST = {halfWidth: 0.8, halfLength: 1, frame: 0.1, frameTop: 0.02, bevel: 0.018, plateY: 0.003, railX: 0.64, railWidth: 0.03, railY: 0.007};
const BOOST_SCALE: Point3 = [0.8, 1, 1];
const BOOST_PAINTS = {
    ...METAL,
    boostPlate: {color: "#2b2f3a", gloss: 0.3},
    amber: {color: "#e88a14", glow: 0.12},
} satisfies Record<string, Paint>;
const CHEVRON = {halfWidth: 0.5, rise: 0.3, thickness: 0.21, outline: 0.045, outlineY: 0, faceY: 0.004};
const PAD_TINTS = {
    plate: {color: "#747474", gloss: 0.2},
    groove: {color: "#474747"},
    mark: {color: "#ffffff", glow: 0.35},
} satisfies Record<string, Paint>;
const EMBLEM_Y = 0.004;
const CIRCLE_SEGMENTS = 28;
const RINGS = {outer: [0.66, 0.8], inner: [0.42, 0.47]} as const;
const TICK = {near: 0.52, far: 0.62, half: 0.035};
const DIAMOND = {outer: 0.8, hole: 0.46, core: 0.26};

export function boostPlateMesh(): PaintedMesh {
    const mesh = new PaintedMesh("BoostPlate", BOOST_PAINTS, BOOST_SCALE), {halfWidth: x, halfLength: z, frame, frameTop, bevel} = BOOST;
    const bar = (low: FloorPoint, high: FloorPoint) => block(mesh, {low: [low[0], 0, low[1]], high: [high[0], frameTop, high[1]], bevel, top: "steel", side: "steelSide", edge: "steelEdge"});
    inlay(mesh, "boostPlate", BOOST.plateY, rectangle([-x + bevel, -z + bevel], [x - bevel, z - bevel]));
    bar([-x, -z], [-x + frame, z]);
    bar([x - frame, -z], [x, z]);
    bar([-x + frame, -z], [x - frame, -z + frame]);
    bar([-x + frame, z - frame], [x - frame, z]);
    for (const side of [-1, 1]) {
        inlay(mesh, "amber", BOOST.railY, rectangle([side * BOOST.railX - BOOST.railWidth, -z + 2 * frame], [side * BOOST.railX + BOOST.railWidth, z - 2 * frame]));
        for (const end of [-1, 1]) addBolt(mesh, side * (x - frame / 2), end * (z - frame / 2), frameTop);
    }
    return mesh;
}

function chevronArm(side: number, grow: number): FloorPoint[] {
    const {halfWidth, rise, thickness} = CHEVRON, x = side * (halfWidth + grow);
    return [[0, rise / 2 + thickness / 2 + grow], [x, -rise / 2 + thickness / 2 + grow], [x, -rise / 2 - thickness / 2 - grow], [0, rise / 2 - thickness / 2 - grow]];
}

export function chevronMesh(): PaintedMesh {
    const mesh = new PaintedMesh("Chevron", {chevron: {color: "#f4f4f4", glow: 0.12}, well: METAL.well});
    for (const side of [-1, 1]) {
        inlay(mesh, "well", CHEVRON.outlineY, chevronArm(side, CHEVRON.outline));
        inlay(mesh, "chevron", CHEVRON.faceY, chevronArm(side, 0));
    }
    return mesh;
}

export function padPlateMesh(): PaintedMesh {
    const mesh = new PaintedMesh("PadPlate", PAD_TINTS);
    inlay(mesh, "plate", 0, rectangle([-1, -1], [1, 1]));
    return mesh;
}

export function startEmblemMesh(): PaintedMesh {
    const mesh = new PaintedMesh("StartEmblem", PAD_TINTS), y = EMBLEM_Y;
    turned(mesh, CIRCLE_SEGMENTS, [
        {paint: "groove", inner: [RINGS.inner[1], y], outer: [RINGS.outer[0], y]},
        {paint: "mark", inner: [RINGS.outer[0], y], outer: [RINGS.outer[1], y]},
        {paint: "mark", inner: [RINGS.inner[0], y], outer: [RINGS.inner[1], y]},
    ]);
    for (const [x, z] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
        const across: FloorPoint = [z * TICK.half, x * TICK.half];
        inlay(mesh, "mark", 2 * y, [[x * TICK.near - across[0], z * TICK.near - across[1]], [x * TICK.far - across[0], z * TICK.far - across[1]], [x * TICK.far + across[0], z * TICK.far + across[1]], [x * TICK.near + across[0], z * TICK.near + across[1]]]);
    }
    return mesh;
}

export function checkpointEmblemMesh(): PaintedMesh {
    const mesh = new PaintedMesh("CheckpointEmblem", PAD_TINTS), corners = (reach: number): FloorPoint[] => [[0, reach], [reach, 0], [0, -reach], [-reach, 0]];
    inlay(mesh, "groove", EMBLEM_Y, corners(1));
    const outer = corners(DIAMOND.outer), hole = corners(DIAMOND.hole);
    outer.forEach((corner, index) => inlay(mesh, "mark", 2 * EMBLEM_Y, [corner, outer[(index + 1) % outer.length], hole[(index + 1) % hole.length], hole[index]]));
    inlay(mesh, "mark", 2 * EMBLEM_Y, corners(DIAMOND.core));
    return mesh;
}
