import type {Entity} from "@jsengine/engine/core";
import {asFloat32Array, MAT4_ELEMENT} from "@jsengine/engine/math";
import type {ReadonlyVec} from "@jsengine/engine/math";
import type {BoardBox} from "./boardPlan";

export interface PlacedBox extends BoardBox {
    readonly entity: Entity;
    readonly matrix: ReadonlyVec<16>;
}

export function boxOf(entity: Entity, matrix: ReadonlyVec<16>): PlacedBox {
    const m = asFloat32Array(matrix).slice(), x = m[MAT4_ELEMENT.m03], y = m[MAT4_ELEMENT.m13], z = m[MAT4_ELEMENT.m23];
    const halfX = Math.hypot(m[MAT4_ELEMENT.m00], m[MAT4_ELEMENT.m02]);
    const halfZ = Math.hypot(m[MAT4_ELEMENT.m20], m[MAT4_ELEMENT.m22]);
    const halfY = Math.hypot(m[MAT4_ELEMENT.m01], m[MAT4_ELEMENT.m11], m[MAT4_ELEMENT.m21]);
    return {
        entity,
        matrix: m as unknown as ReadonlyVec<16>,
        minX: x - halfX,
        maxX: x + halfX,
        minZ: z - halfZ,
        maxZ: z + halfZ,
        topUnits: y + halfY,
        bottomUnits: y - halfY,
    };
}
