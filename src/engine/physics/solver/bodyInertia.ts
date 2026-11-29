import type {ColliderParts} from "../colliderParts";
import {axisOffset, halfExtent} from "../contacts/boxAxes";
import type {OwnerSlots} from "../ownerSlots";
import {AXIS_X, AXIS_Y, AXIS_Z, BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z, BOX_STRIDE} from "../shapes/box";
import {SHAPE_SPHERE} from "../shapeRecords";

export const INERTIA_STRIDE = 9;
export const INERTIA_XX = 0, INERTIA_XY = 1, INERTIA_XZ = 2;
export const INERTIA_YX = 3, INERTIA_YY = 4, INERTIA_YZ = 5;
export const INERTIA_ZX = 6, INERTIA_ZY = 7, INERTIA_ZZ = 8;

const SPHERE_VOLUME_PER_PI_CUBED_RADIUS = 4 / 3;
const BOX_VOLUME_PER_HALF_EXTENT_PRODUCT = 8;
const BOX_SHADOW_AREA_PER_HALF_EXTENT_PRODUCT = 4;
const SOLID_SPHERE_MOMENT_PER_MASS_RADIUS_SQUARED = 2 / 5;
const SOLID_BOX_MOMENT_PER_MASS_HALF_EXTENT_SQUARED = 1 / 3;
const SINGULAR_DETERMINANT_PER_CUBED_TRACE = 1e-12;
const SINGULAR_MOMENT_PER_TRACE = 1e-12;
const NO_ROTATION = 0;

const SUM_XX = 0, SUM_YY = 1, SUM_ZZ = 2, SUM_XY = 3, SUM_XZ = 4, SUM_YZ = 5;
const SUM_COMPONENTS = 6;
let sum: Float64Array;
let sumAllocated = false;

function partWeight(parts: ColliderParts, part: number, ignoreZ: boolean): number {
    if (parts.kind[part] === SHAPE_SPHERE) {
        const radius = parts.radius[part];
        return ignoreZ ? Math.PI * radius * radius : SPHERE_VOLUME_PER_PI_CUBED_RADIUS * Math.PI * radius * radius * radius;
    }
    const boxes = parts.boxes, offset = part * BOX_STRIDE;
    const h0 = halfExtent(boxes, offset, 0), h1 = halfExtent(boxes, offset, 1), h2 = halfExtent(boxes, offset, 2);
    if (!ignoreZ) return BOX_VOLUME_PER_HALF_EXTENT_PRODUCT * h0 * h1 * h2;
    const z0 = Math.abs(boxes[axisOffset(offset, 0) + AXIS_Z]);
    const z1 = Math.abs(boxes[axisOffset(offset, 1) + AXIS_Z]);
    const z2 = Math.abs(boxes[axisOffset(offset, 2) + AXIS_Z]);
    return BOX_SHADOW_AREA_PER_HALF_EXTENT_PRODUCT * (h1 * h2 * z0 + h0 * h2 * z1 + h0 * h1 * z2);
}

function addShiftedPointMass(mass: number, dx: number, dy: number, dz: number): void {
    sum[SUM_XX] += mass * (dy * dy + dz * dz);
    sum[SUM_YY] += mass * (dx * dx + dz * dz);
    sum[SUM_ZZ] += mass * (dx * dx + dy * dy);
    sum[SUM_XY] -= mass * dx * dy;
    sum[SUM_XZ] -= mass * dx * dz;
    sum[SUM_YZ] -= mass * dy * dz;
}

function addAxisMoment(boxes: Float64Array, axisStart: number, moment: number): void {
    const x = boxes[axisStart + AXIS_X], y = boxes[axisStart + AXIS_Y], z = boxes[axisStart + AXIS_Z];
    sum[SUM_XX] += moment * x * x;
    sum[SUM_YY] += moment * y * y;
    sum[SUM_ZZ] += moment * z * z;
    sum[SUM_XY] += moment * x * y;
    sum[SUM_XZ] += moment * x * z;
    sum[SUM_YZ] += moment * y * z;
}

function addBoxMoments(boxes: Float64Array, offset: number, mass: number): void {
    const h0 = halfExtent(boxes, offset, 0), h1 = halfExtent(boxes, offset, 1), h2 = halfExtent(boxes, offset, 2);
    const perMass = mass * SOLID_BOX_MOMENT_PER_MASS_HALF_EXTENT_SQUARED;
    addAxisMoment(boxes, axisOffset(offset, 0), perMass * (h1 * h1 + h2 * h2));
    addAxisMoment(boxes, axisOffset(offset, 1), perMass * (h0 * h0 + h2 * h2));
    addAxisMoment(boxes, axisOffset(offset, 2), perMass * (h0 * h0 + h1 * h1));
}

function addSphereMoments(radius: number, mass: number): void {
    const moment = SOLID_SPHERE_MOMENT_PER_MASS_RADIUS_SQUARED * mass * radius * radius;
    sum[SUM_XX] += moment;
    sum[SUM_YY] += moment;
    sum[SUM_ZZ] += moment;
}

function addPartInertia(parts: ColliderParts, part: number, mass: number, originX: number, originY: number, originZ: number): void {
    const boxes = parts.boxes, offset = part * BOX_STRIDE;
    addShiftedPointMass(mass, boxes[offset + BOX_CENTRE_X] - originX, boxes[offset + BOX_CENTRE_Y] - originY, boxes[offset + BOX_CENTRE_Z] - originZ);
    if (parts.kind[part] === SHAPE_SPHERE) addSphereMoments(parts.radius[part], mass);
    else addBoxMoments(boxes, offset, mass);
}

function writeLockedRotation(out: Float64Array, offset: number): void {
    for (let k = 0; k < INERTIA_STRIDE; k++) out[offset + k] = NO_ROTATION;
}

function writePlanarInverse(out: Float64Array, offset: number): void {
    const zz = sum[SUM_ZZ], trace = sum[SUM_XX] + sum[SUM_YY] + zz;
    writeLockedRotation(out, offset);
    if (zz > SINGULAR_MOMENT_PER_TRACE * trace) out[offset + INERTIA_ZZ] = 1 / zz;
}

function writeSpaceInverse(out: Float64Array, offset: number): void {
    const xx = sum[SUM_XX], yy = sum[SUM_YY], zz = sum[SUM_ZZ], xy = sum[SUM_XY], xz = sum[SUM_XZ], yz = sum[SUM_YZ];
    const coXX = yy * zz - yz * yz, coXY = xz * yz - xy * zz, coXZ = xy * yz - yy * xz;
    const coYY = xx * zz - xz * xz, coYZ = xy * xz - xx * yz, coZZ = xx * yy - xy * xy;
    const determinant = xx * coXX + xy * coXY + xz * coXZ;
    const trace = xx + yy + zz;
    if (Math.abs(determinant) <= SINGULAR_DETERMINANT_PER_CUBED_TRACE * trace * trace * trace) {
        writeLockedRotation(out, offset);
        return;
    }
    const inverse = 1 / determinant;
    out[offset + INERTIA_XX] = coXX * inverse;
    out[offset + INERTIA_XY] = coXY * inverse;
    out[offset + INERTIA_XZ] = coXZ * inverse;
    out[offset + INERTIA_YX] = coXY * inverse;
    out[offset + INERTIA_YY] = coYY * inverse;
    out[offset + INERTIA_YZ] = coYZ * inverse;
    out[offset + INERTIA_ZX] = coXZ * inverse;
    out[offset + INERTIA_ZY] = coYZ * inverse;
    out[offset + INERTIA_ZZ] = coZZ * inverse;
}

export function writeInverseInertiaAboutOrigin(parts: ColliderParts, slots: OwnerSlots, slot: number,
                                               originX: number, originY: number, originZ: number, mass: number, ignoreZ: boolean,
                                               out: Float64Array, offset: number): void {
    if (!sumAllocated) {
        sum = new Float64Array(SUM_COMPONENTS);
        sumAllocated = true;
    }
    const byOwner = parts.byOwner, first = slots.firstPart[slot], count = slots.partCount[slot], end = first + count;
    let totalWeight = 0;
    for (let k = first; k < end; k++) totalWeight += partWeight(parts, byOwner[k], ignoreZ);
    sum.fill(0);
    for (let k = first; k < end; k++) {
        const part = byOwner[k];
        const partMass = totalWeight > 0 ? mass * partWeight(parts, part, ignoreZ) / totalWeight : mass / count;
        addPartInertia(parts, part, partMass, originX, originY, originZ);
    }
    if (ignoreZ) writePlanarInverse(out, offset);
    else writeSpaceInverse(out, offset);
}
