import {NULL_ENTITY} from "@jsengine/engine/core";
import {Vec} from "@jsengine/engine/math";
import type {ReadonlyVec} from "@jsengine/engine/math";
import type {PhysicsCasts} from "@jsengine/engine/physics";

const DOWN: ReadonlyVec<3> = Vec.alloc3(0, -1, 0);
const SIDES = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const;
const SAME_HEIGHT_UNITS = 0.01;
const from = Vec.alloc3();

interface CastPoint {
    readonly x: number;
    readonly y: number;
    readonly z: number;
}

export function levelFloorUnder(ground: PhysicsCasts, {x, y, z}: CastPoint, radiusUnits: number, reachUnits: number): number | undefined {
    let floorYUnits: number | undefined;
    for (const [right, forward] of SIDES) {
        Vec.set3(from, x + right * radiusUnits, y, z + forward * radiusUnits);
        if (!ground.raycast(from, DOWN, reachUnits, NULL_ENTITY)) return undefined;
        const hitYUnits = Vec.y(ground.hit.point);
        if (Math.abs((floorYUnits ?? hitYUnits) - hitYUnits) > SAME_HEIGHT_UNITS) return undefined;
        floorYUnits = hitYUnits;
    }
    return floorYUnits;
}
