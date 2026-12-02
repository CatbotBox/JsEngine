import type {ColliderParts} from "../colliderParts";
import {axisOffset, halfExtent} from "../contacts/boxAxes";
import type {OwnerSlots} from "../ownerSlots";
import {
    INERTIA_SUM_COMPONENTS,
    INERTIA_SUM_XX,
    INERTIA_SUM_XY,
    INERTIA_SUM_XZ,
    INERTIA_SUM_YY,
    INERTIA_SUM_YZ,
    INERTIA_SUM_ZZ,
    shapeExtensionOf,
} from "../shapeExtensions";
import {AXIS_X, AXIS_Y, AXIS_Z, BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z, BOX_STRIDE} from "../shapes/box";
import {FIRST_EXTENSION_SHAPE, SHAPE_SPHERE} from "../shapeRecords";

export const INERTIA_STRIDE = 9;
export const INERTIA_XX = 0, INERTIA_XY = 1, INERTIA_XZ = 2;
export const INERTIA_YX = 3, INERTIA_YY = 4, INERTIA_YZ = 5;
export const INERTIA_ZX = 6, INERTIA_ZY = 7, INERTIA_ZZ = 8;
export const CENTRE_OFFSET_FLOATS = 3;
export const CENTRE_OFFSET_X = 0, CENTRE_OFFSET_Y = 1, CENTRE_OFFSET_Z = 2;

const SPHERE_VOLUME_PER_PI_CUBED_RADIUS = 4 / 3;
const BOX_VOLUME_PER_HALF_EXTENT_PRODUCT = 8;
const BOX_SHADOW_AREA_PER_HALF_EXTENT_PRODUCT = 4;
const SOLID_SPHERE_MOMENT_PER_MASS_RADIUS_SQUARED = 2 / 5;
const SOLID_BOX_MOMENT_PER_MASS_HALF_EXTENT_SQUARED = 1 / 3;
const SINGULAR_DETERMINANT_PER_CUBED_TRACE = 1e-12;
const SINGULAR_MOMENT_PER_TRACE = 1e-12;
const NO_ROTATION = 0;
const NO_OFFSET = 0;

let sum: Float64Array;
let sumAllocated = false;

function partWeight(parts: ColliderParts, part: number, ignoreZ: boolean): number {
    const kind = parts.kind[part];
    if (kind === SHAPE_SPHERE) {
        const radius = parts.radius[part];
        return ignoreZ ? Math.PI * radius * radius : SPHERE_VOLUME_PER_PI_CUBED_RADIUS * Math.PI * radius * radius * radius;
    }
    if (kind >= FIRST_EXTENSION_SHAPE) return shapeExtensionOf(kind).weight(parts, part, ignoreZ);
    const boxes = parts.boxes, offset = part * BOX_STRIDE;
    const h0 = halfExtent(boxes, offset, 0), h1 = halfExtent(boxes, offset, 1), h2 = halfExtent(boxes, offset, 2);
    if (!ignoreZ) return BOX_VOLUME_PER_HALF_EXTENT_PRODUCT * h0 * h1 * h2;
    const z0 = Math.abs(boxes[axisOffset(offset, 0) + AXIS_Z]);
    const z1 = Math.abs(boxes[axisOffset(offset, 1) + AXIS_Z]);
    const z2 = Math.abs(boxes[axisOffset(offset, 2) + AXIS_Z]);
    return BOX_SHADOW_AREA_PER_HALF_EXTENT_PRODUCT * (h1 * h2 * z0 + h0 * h2 * z1 + h0 * h1 * z2);
}

function addShiftedPointMass(mass: number, dx: number, dy: number, dz: number): void {
    sum[INERTIA_SUM_XX] += mass * (dy * dy + dz * dz);
    sum[INERTIA_SUM_YY] += mass * (dx * dx + dz * dz);
    sum[INERTIA_SUM_ZZ] += mass * (dx * dx + dy * dy);
    sum[INERTIA_SUM_XY] -= mass * dx * dy;
    sum[INERTIA_SUM_XZ] -= mass * dx * dz;
    sum[INERTIA_SUM_YZ] -= mass * dy * dz;
}

function addAxisMoment(boxes: Float64Array, axisStart: number, moment: number): void {
    const x = boxes[axisStart + AXIS_X], y = boxes[axisStart + AXIS_Y], z = boxes[axisStart + AXIS_Z];
    sum[INERTIA_SUM_XX] += moment * x * x;
    sum[INERTIA_SUM_YY] += moment * y * y;
    sum[INERTIA_SUM_ZZ] += moment * z * z;
    sum[INERTIA_SUM_XY] += moment * x * y;
    sum[INERTIA_SUM_XZ] += moment * x * z;
    sum[INERTIA_SUM_YZ] += moment * y * z;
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
    sum[INERTIA_SUM_XX] += moment;
    sum[INERTIA_SUM_YY] += moment;
    sum[INERTIA_SUM_ZZ] += moment;
}

function partMassOf(parts: ColliderParts, part: number, mass: number, totalWeight: number, count: number, ignoreZ: boolean): number {
    return totalWeight > 0 ? mass * partWeight(parts, part, ignoreZ) / totalWeight : mass / count;
}

function addPartInertia(parts: ColliderParts, part: number, mass: number, originX: number, originY: number, originZ: number,
                        centreOffsetX: number, centreOffsetY: number, centreOffsetZ: number): void {
    const boxes = parts.boxes, offset = part * BOX_STRIDE;
    addShiftedPointMass(mass, boxes[offset + BOX_CENTRE_X] - originX - centreOffsetX, boxes[offset + BOX_CENTRE_Y] - originY - centreOffsetY,
        boxes[offset + BOX_CENTRE_Z] - originZ - centreOffsetZ);
    const kind = parts.kind[part];
    if (kind === SHAPE_SPHERE) addSphereMoments(parts.radius[part], mass);
    else if (kind >= FIRST_EXTENSION_SHAPE) shapeExtensionOf(kind).addInertia(parts, part, mass, sum);
    else addBoxMoments(boxes, offset, mass);
}

function writeLockedRotation(out: Float64Array, offset: number): void {
    for (let k = 0; k < INERTIA_STRIDE; k++) out[offset + k] = NO_ROTATION;
}

function writePlanarInverse(out: Float64Array, offset: number): void {
    const zz = sum[INERTIA_SUM_ZZ], trace = sum[INERTIA_SUM_XX] + sum[INERTIA_SUM_YY] + zz;
    writeLockedRotation(out, offset);
    if (zz > SINGULAR_MOMENT_PER_TRACE * trace) out[offset + INERTIA_ZZ] = 1 / zz;
}

function writeSpaceInverse(out: Float64Array, offset: number): void {
    const xx = sum[INERTIA_SUM_XX], yy = sum[INERTIA_SUM_YY], zz = sum[INERTIA_SUM_ZZ], xy = sum[INERTIA_SUM_XY], xz = sum[INERTIA_SUM_XZ], yz = sum[INERTIA_SUM_YZ];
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

export function writeCentreOffsetAndInverseInertia(parts: ColliderParts, slots: OwnerSlots, slot: number,
                                                   originX: number, originY: number, originZ: number, mass: number, ignoreZ: boolean,
                                                   centreOffsetOut: Float64Array, inertiaOut: Float64Array, inertiaOffset: number): void {
    if (!sumAllocated) {
        sum = new Float64Array(INERTIA_SUM_COMPONENTS);
        sumAllocated = true;
    }
    const byOwner = parts.byOwner, boxes = parts.boxes, first = slots.firstPart[slot], count = slots.partCount[slot], end = first + count;
    let totalWeight = 0;
    for (let k = first; k < end; k++) totalWeight += partWeight(parts, byOwner[k], ignoreZ);
    let massSum = 0, weightedX = 0, weightedY = 0, weightedZ = 0;
    for (let k = first; k < end; k++) {
        const part = byOwner[k], offset = part * BOX_STRIDE, partMass = partMassOf(parts, part, mass, totalWeight, count, ignoreZ);
        massSum += partMass;
        weightedX += partMass * (boxes[offset + BOX_CENTRE_X] - originX);
        weightedY += partMass * (boxes[offset + BOX_CENTRE_Y] - originY);
        if (!ignoreZ) weightedZ += partMass * (boxes[offset + BOX_CENTRE_Z] - originZ);
    }
    const centreOffsetX = massSum > 0 ? weightedX / massSum : NO_OFFSET;
    const centreOffsetY = massSum > 0 ? weightedY / massSum : NO_OFFSET;
    const centreOffsetZ = massSum > 0 ? weightedZ / massSum : NO_OFFSET;
    centreOffsetOut[CENTRE_OFFSET_X] = centreOffsetX;
    centreOffsetOut[CENTRE_OFFSET_Y] = centreOffsetY;
    centreOffsetOut[CENTRE_OFFSET_Z] = centreOffsetZ;
    sum.fill(0);
    for (let k = first; k < end; k++) {
        const part = byOwner[k];
        addPartInertia(parts, part, partMassOf(parts, part, mass, totalWeight, count, ignoreZ), originX, originY, originZ, centreOffsetX, centreOffsetY, centreOffsetZ);
    }
    if (ignoreZ) writePlanarInverse(inertiaOut, inertiaOffset);
    else writeSpaceInverse(inertiaOut, inertiaOffset);
}
