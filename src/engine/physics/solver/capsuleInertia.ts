import {INERTIA_SUM_XX, INERTIA_SUM_XY, INERTIA_SUM_XZ, INERTIA_SUM_YY, INERTIA_SUM_YZ, INERTIA_SUM_ZZ} from "../shapeExtensions";
import {AXIS_X, AXIS_Y, AXIS_Z, BOX_STRIDE} from "../shapes/box";
import {CAPSULE_AXIS, CAPSULE_HALF} from "../shapes/capsule";
import type {ShapeRecords} from "../shapeRecords";

const SPHERE_VOLUME_PER_PI_CUBED_RADIUS = 4 / 3;
const CYLINDER_VOLUME_PER_PI_SQUARED_RADIUS_HALF_HEIGHT = 2;
const STADIUM_BAND_AREA_PER_RADIUS_HALF_LENGTH = 4;
const SOLID_CYLINDER_AXIAL_MOMENT_PER_MASS_RADIUS_SQUARED = 1 / 2;
const SOLID_CYLINDER_ACROSS_MOMENT_PER_MASS_HALF_HEIGHT_SQUARED = 1 / 3;
const SOLID_CYLINDER_ACROSS_MOMENT_PER_MASS_RADIUS_SQUARED = 1 / 4;
const SOLID_SPHERE_MOMENT_PER_MASS_RADIUS_SQUARED = 2 / 5;
const HEMISPHERE_PAIR_SHIFT_MOMENT_PER_MASS_HALF_HEIGHT_RADIUS = 3 / 4;
const NO_VOLUME = 0;

export function capsuleWeight(capsules: ShapeRecords, capsule: number, ignoreZ: boolean): number {
    const radius = capsules.radius[capsule], half = capsules.boxes[capsule * BOX_STRIDE + CAPSULE_HALF];
    if (ignoreZ) return STADIUM_BAND_AREA_PER_RADIUS_HALF_LENGTH * radius * half + Math.PI * radius * radius;
    return Math.PI * radius * radius * (CYLINDER_VOLUME_PER_PI_SQUARED_RADIUS_HALF_HEIGHT * half + SPHERE_VOLUME_PER_PI_CUBED_RADIUS * radius);
}

export function addCapsuleInertia(capsules: ShapeRecords, capsule: number, mass: number, sum: Float64Array): void {
    const boxes = capsules.boxes, offset = capsule * BOX_STRIDE, axis = offset + CAPSULE_AXIS;
    const radius = capsules.radius[capsule], half = boxes[offset + CAPSULE_HALF];
    const cylinderPerDisc = CYLINDER_VOLUME_PER_PI_SQUARED_RADIUS_HALF_HEIGHT * half, spherePerDisc = SPHERE_VOLUME_PER_PI_CUBED_RADIUS * radius;
    const perDisc = cylinderPerDisc + spherePerDisc;
    if (!(perDisc > NO_VOLUME)) return;
    const cylinderMass = mass * cylinderPerDisc / perDisc, sphereMass = mass - cylinderMass;
    const radiusSquared = radius * radius, halfSquared = half * half;
    const axial = (cylinderMass * SOLID_CYLINDER_AXIAL_MOMENT_PER_MASS_RADIUS_SQUARED + sphereMass * SOLID_SPHERE_MOMENT_PER_MASS_RADIUS_SQUARED) * radiusSquared;
    const across = cylinderMass * (SOLID_CYLINDER_ACROSS_MOMENT_PER_MASS_HALF_HEIGHT_SQUARED * halfSquared + SOLID_CYLINDER_ACROSS_MOMENT_PER_MASS_RADIUS_SQUARED * radiusSquared)
        + sphereMass * (SOLID_SPHERE_MOMENT_PER_MASS_RADIUS_SQUARED * radiusSquared + halfSquared + HEMISPHERE_PAIR_SHIFT_MOMENT_PER_MASS_HALF_HEIGHT_RADIUS * half * radius);
    const ax = boxes[axis + AXIS_X], ay = boxes[axis + AXIS_Y], az = boxes[axis + AXIS_Z], alongAxis = axial - across;
    sum[INERTIA_SUM_XX] += across + alongAxis * ax * ax;
    sum[INERTIA_SUM_YY] += across + alongAxis * ay * ay;
    sum[INERTIA_SUM_ZZ] += across + alongAxis * az * az;
    sum[INERTIA_SUM_XY] += alongAxis * ax * ay;
    sum[INERTIA_SUM_XZ] += alongAxis * ax * az;
    sum[INERTIA_SUM_YZ] += alongAxis * ay * az;
}
