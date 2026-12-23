import {PaintedMesh} from "../paintedMesh";
import type {Paint} from "../paintedMesh";
import {block, inlay, rectangle} from "../shapes";
import type {FloorPoint} from "../shapes";
import {CREAM, HAZARD, METAL} from "./paints";
import {diagonalStripes} from "./stripes";

const PLANK_TINTS = {
    plank: {color: "#ffffff", gloss: 0.12},
    plankEdge: {color: "#8f8f8f"},
    plankAlternate: {color: "#e2e2e2", gloss: 0.12},
    platformSkirt: {color: "#8a8a8a"},
} satisfies Record<string, Paint>;
const HALF = 0.5;
const PLANK_BEVEL = 0.018;
const RIM = {width: 0.11, y: 0.012, curb: 0.02};
const ARROW = {tip: 0.5, neck: 0.24, head: 0.2, shaft: 0.075, near: 0.09, y: 0.008, outlineY: 0.004, outline: 0.035, pointGrow: 1.6};
const RAIL = {half: 0.035, height: 0.05};

export function plankMesh(paint: "plank" | "plankAlternate"): PaintedMesh {
    const mesh = new PaintedMesh("Plank", PLANK_TINTS);
    const edge = HALF - 2 * PLANK_BEVEL;
    inlay(mesh, "plankEdge", 0, rectangle([-HALF, -HALF], [HALF, -edge]));
    inlay(mesh, "plankEdge", 0, rectangle([-HALF, edge], [HALF, HALF]));
    inlay(mesh, paint, 0, rectangle([-HALF, -edge], [HALF, edge]));
    return mesh;
}

export function skirtMesh(): PaintedMesh {
    const mesh = new PaintedMesh("Skirt", PLANK_TINTS);
    for (const side of [-1, 1]) {
        mesh.flat("platformSkirt", [side, 0, 0], [[side, -1, -1], [side, 1, -1], [side, 1, 1], [side, -1, 1]]);
        mesh.flat("platformSkirt", [0, 0, side], [[-1, -1, side], [1, -1, side], [1, 1, side], [-1, 1, side]]);
    }
    return mesh;
}

export function hazardRimMesh(): PaintedMesh {
    const mesh = new PaintedMesh("HazardRim", HAZARD);
    for (const {first, outline} of diagonalStripes()) {
        const paint = first ? "hazardYellow" : "hazardBlack";
        inlay(mesh, paint, RIM.y, outline.map(([along, across]) => [along - HALF, -RIM.width * across]));
        mesh.flat(paint, [0, 0, 1], outline.map(([along, across]) => [along - HALF, RIM.y - RIM.width * across, 0]));
    }
    return mesh;
}

function arrowOutline(side: number, grow: number): readonly (readonly FloorPoint[])[] {
    const {tip, neck, head, shaft, near} = ARROW;
    return [
        [[side * (tip + ARROW.pointGrow * grow), 0], [side * (neck - grow), head + ARROW.pointGrow * grow], [side * (neck - grow), -head - ARROW.pointGrow * grow]],
        rectangle([Math.min(side * (near - grow), side * neck), -shaft - grow], [Math.max(side * (near - grow), side * neck), shaft + grow]),
    ];
}

export function axisArrowsMesh(): PaintedMesh {
    const mesh = new PaintedMesh("AxisArrows", {cream: CREAM, well: METAL.well});
    for (const side of [-1, 1]) {
        for (const outline of arrowOutline(side, ARROW.outline)) inlay(mesh, "well", ARROW.outlineY, outline);
        for (const outline of arrowOutline(side, 0)) inlay(mesh, "cream", ARROW.y, outline);
    }
    return mesh;
}

export function guideRailMesh(): PaintedMesh {
    const mesh = new PaintedMesh("GuideRail", METAL);
    block(mesh, {low: [-HALF, 0, -RAIL.half], high: [HALF, RAIL.height, RAIL.half], bevel: 0, top: "steelSide", side: "dark"});
    return mesh;
}
