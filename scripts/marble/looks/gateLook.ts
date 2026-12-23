import {PaintedMesh} from "../paintedMesh";
import type {Paint} from "../paintedMesh";
import {block, inlay, rectangle} from "../shapes";
import {METAL} from "./paints";

const TINTS = {
    lit: {color: "#e6e6e6", glow: 0.06},
    unlit: {color: "#303030", gloss: 0.3},
    unlitSide: {color: "#2c2c2c"},
} satisfies Record<string, Paint>;
const GATE = {halfHeight: 0.4, halfDepth: 0.2};
const HALF = 0.5;
const BAR = {from: 0.2, to: 0.8};
const CHECK = {columns: 2, topRows: 2, faceRows: 4};
const POST = {width: 0.09, bevel: 0.02};
const RAIL = {depth: 0.035, lift: 0.004};
const EVEN = 2;

function checked(column: number, row: number): "lit" | "unlit" {
    return (column + row) % EVEN === 0 ? "lit" : "unlit";
}

export function barsCellMesh(): PaintedMesh {
    const mesh = new PaintedMesh("BarsCell", TINTS), {halfHeight: y, halfDepth: z} = GATE;
    for (const [paint, x0, x1] of [["unlit", 0, BAR.from], ["lit", BAR.from, BAR.to], ["unlit", BAR.to, 1]] as const) {
        inlay(mesh, paint, y, rectangle([x0, -z], [x1, z]));
        for (const side of [-1, 1]) mesh.flat(paint, [0, 0, side], [[x0, -y, side * z], [x1, -y, side * z], [x1, y, side * z], [x0, y, side * z]]);
    }
    return mesh;
}

export function checksCellMesh(): PaintedMesh {
    const mesh = new PaintedMesh("ChecksCell", TINTS), {halfHeight: y, halfDepth: z} = GATE, {columns, topRows, faceRows} = CHECK;
    for (let column = 0; column < columns; column++) {
        const x0 = column / columns, x1 = (column + 1) / columns;
        for (let row = 0; row < topRows; row++) inlay(mesh, checked(column, row), y, rectangle([x0, -z + 2 * z * row / topRows], [x1, -z + 2 * z * (row + 1) / topRows]));
        for (let row = 0; row < faceRows; row++) {
            const y1 = y - 2 * y * row / faceRows, y0 = y - 2 * y * (row + 1) / faceRows;
            for (const side of [-1, 1]) mesh.flat(checked(column, row + (side < 0 ? 1 : 0)), [0, 0, side], [[x0, y0, side * z], [x1, y0, side * z], [x1, y1, side * z], [x0, y1, side * z]]);
        }
    }
    return mesh;
}

export function gatePostMesh(): PaintedMesh {
    const mesh = new PaintedMesh("GatePost", METAL), {halfHeight: y, halfDepth: z} = GATE;
    block(mesh, {low: [-POST.width, -y, -z], high: [0, y, z], bevel: POST.bevel, top: "steel", side: "steelSide", edge: "steelEdge"});
    return mesh;
}

export function gateRailMesh(): PaintedMesh {
    const mesh = new PaintedMesh("GateRail", METAL), {halfHeight: y, halfDepth: z} = GATE, {depth, lift} = RAIL;
    inlay(mesh, "steelEdge", y + lift, rectangle([-HALF, -z], [HALF, -z + depth]));
    mesh.flat("steel", [0, 0, -1], [[-HALF, y + lift, -z - lift], [HALF, y + lift, -z - lift], [HALF, y - depth, -z - lift], [-HALF, y - depth, -z - lift]]);
    return mesh;
}
