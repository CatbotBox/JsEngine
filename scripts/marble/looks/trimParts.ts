import {PaintedMesh} from "../paintedMesh";
import {block, turned} from "../shapes";
import {METAL} from "./paints";

const HALF_LENGTH = 0.5;
const BAR = {width: 0.09, height: 0.02, bevel: 0.015};
const PLATE = {size: 0.16, height: 0.024, bevel: 0.015};
const BOLT = {washer: 0.049, segments: 6, radius: 0.036, shoulder: 0.026, height: 0.03, flat: 0.018};

export function trimBarMesh(): PaintedMesh {
    const mesh = new PaintedMesh("TrimBar", METAL);
    block(mesh, {low: [-HALF_LENGTH, 0, -BAR.width], high: [HALF_LENGTH, BAR.height, 0], bevel: BAR.bevel, top: "steel", side: "steelSide", edge: "steelEdge"});
    return mesh;
}

export function trimCornerMesh(): PaintedMesh {
    const mesh = new PaintedMesh("TrimCorner", METAL), middle = -PLATE.size / 2;
    block(mesh, {low: [-PLATE.size, 0, -PLATE.size], high: [0, PLATE.height, 0], bevel: PLATE.bevel, top: "steel", side: "steelSide", edge: "steelEdge"});
    addBolt(mesh, middle, middle, PLATE.height);
    return mesh;
}

export function addBolt(mesh: PaintedMesh, x: number, z: number, floorY: number): void {
    const shoulder = floorY + BOLT.shoulder - PLATE.height, top = floorY + BOLT.height - PLATE.height;
    turned(mesh, BOLT.segments, [
        {paint: "well", inner: [BOLT.radius, floorY + BOLT.shoulder - PLATE.height], outer: [BOLT.washer, floorY]},
        {paint: "bolt", inner: [BOLT.flat, top], outer: [BOLT.radius, shoulder]},
        {paint: "bolt", inner: [0, top], outer: [BOLT.flat, top]},
    ], [x, z]);
}
