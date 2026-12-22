import {PaintedMesh} from "../paintedMesh";
import type {Paint} from "../paintedMesh";
import {block, inlay} from "../shapes";
import type {FloorPoint} from "../shapes";
import {METAL} from "./paints";

const TINTS = {
    beltTop: {color: "#d8d8d8"},
    beltSide: {color: "#8c8c8c"},
    beltRib: {color: "#ffffff", glow: 0.12},
} satisfies Record<string, Paint>;
const HALF = 0.5;
const RIB = {width: 0.05, y: 0.003};
const DRUM = {segments: 10, rim: 0.17, hub: 0.12, axle: 0.05, reach: 0.004, y: -0.25};
const DRUM_LAYERS = [["steelSide", DRUM.rim], ["dark", DRUM.hub], ["bolt", DRUM.axle]] as const;
const ARROW = {inner: 0.06, thickness: 0.95, outlineY: -0.04, y: -0.02};

export function beltSlabMesh(): PaintedMesh {
    const mesh = new PaintedMesh("BeltSlab", TINTS);
    block(mesh, {low: [-1, -1, -1], high: [1, 1, 1], bevel: 0, top: "beltTop", side: "beltSide"});
    return mesh;
}

export function beltRibMesh(): PaintedMesh {
    const mesh = new PaintedMesh("BeltRib", TINTS);
    inlay(mesh, "beltRib", RIB.y, [[-HALF, -RIB.width / 2], [HALF, -RIB.width / 2], [HALF, RIB.width / 2], [-HALF, RIB.width / 2]]);
    return mesh;
}

export function beltDrumMesh(): PaintedMesh {
    const mesh = new PaintedMesh("BeltDrum", METAL);
    DRUM_LAYERS.forEach(([paint, radius], layer) => {
        mesh.flat(paint, [0, 0, -1], Array.from({length: DRUM.segments}, (_, segment) => {
            const azimuth = 2 * Math.PI * segment / DRUM.segments;
            return [radius * Math.cos(azimuth), DRUM.y + radius * Math.sin(azimuth), -DRUM.reach * (layer + 1)];
        }));
    });
    return mesh;
}

function arrowArm(side: number, grow: number): FloorPoint[] {
    const outer = side * (1 - ARROW.inner + grow), tail = 1 - ARROW.thickness;
    return [[0, 1 - ARROW.inner + grow], [outer, tail - ARROW.inner + grow], [outer, -1 + ARROW.inner - grow], [0, -tail + ARROW.inner - grow]];
}

export function beltArrowMesh(): PaintedMesh {
    const mesh = new PaintedMesh("BeltArrow", {beltArrow: {color: "#f4f4f4", glow: 0.1}, well: METAL.well});
    for (const side of [-1, 1]) {
        inlay(mesh, "well", ARROW.outlineY, arrowArm(side, ARROW.inner));
        inlay(mesh, "beltArrow", ARROW.y, arrowArm(side, 0));
    }
    return mesh;
}
