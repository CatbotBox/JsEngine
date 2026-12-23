import {PaintedMesh} from "../paintedMesh";
import {aroundAxis, block, inlay} from "../shapes";
import type {FloorPoint} from "../shapes";
import {METAL} from "./paints";

const HALF_LENGTH = 0.5;
const BAR = {width: 0.09, height: 0.02, bevel: 0.015};
const PLATE = {size: 0.16, height: 0.024, bevel: 0.015};
const BOLT = {sides: 6, washer: 0.049, head: 0.033, washerLift: 0.002, headLift: 0.006};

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
    const hexagon = (radius: number) => Array.from({length: BOLT.sides}, (_, side): FloorPoint => {
        const [across, , along] = aroundAxis(radius, floorY, side / BOLT.sides);
        return [x + across, z + along];
    });
    inlay(mesh, "well", floorY + BOLT.washerLift, hexagon(BOLT.washer));
    inlay(mesh, "bolt", floorY + BOLT.headLift, hexagon(BOLT.head));
}
