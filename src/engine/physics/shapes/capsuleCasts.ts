import type {ShapeRecords} from "../shapeRecords";
import {AXIS_X, AXIS_Y, AXIS_Z, BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z, BOX_STRIDE} from "./box";
import {CAPSULE_AXIS, CAPSULE_HALF} from "./capsule";
import {
    CONTACT_NORMAL_X,
    CONTACT_NORMAL_Y,
    CONTACT_NORMAL_Z,
    CONTACT_POINT_X,
    CONTACT_POINT_Y,
    CONTACT_POINT_Z,
    hitWithin,
    NO_HIT,
    nearestOf,
    sphereDistance,
} from "./rayCasts";
import {closestParameterToPoint} from "./segments";

const START_INSIDE_DISTANCE = 0;

export function capsuleCastDistance(capsules: ShapeRecords, capsule: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number,
                                    castRadius: number, limit: number): number {
    const c = capsules.boxes, o = capsule * BOX_STRIDE, axis = o + CAPSULE_AXIS;
    const cx = c[o + BOX_CENTRE_X], cy = c[o + BOX_CENTRE_Y], cz = c[o + BOX_CENTRE_Z];
    const ax = c[axis + AXIS_X], ay = c[axis + AXIS_Y], az = c[axis + AXIS_Z], half = c[o + CAPSULE_HALF];
    const reach = capsules.radius[capsule] + castRadius;
    const mx = ox - cx, my = oy - cy, mz = oz - cz;
    const along = mx * ax + my * ay + mz * az, directionAlong = dx * ax + dy * ay + dz * az;
    const kept = along < -half ? -half : along > half ? half : along;
    const gx = mx - ax * kept, gy = my - ay * kept, gz = mz - az * kept;
    if (gx * gx + gy * gy + gz * gz <= reach * reach) return START_INSIDE_DISTANCE;
    const sideC = mx * mx + my * my + mz * mz - along * along - reach * reach;
    if (sideC > 0) {
        const sideB = mx * dx + my * dy + mz * dz - along * directionAlong;
        if (sideB >= 0) return NO_HIT;
        const sideA = dx * dx + dy * dy + dz * dz - directionAlong * directionAlong;
        const disc = sideB * sideB - sideA * sideC;
        if (disc < 0) return NO_HIT;
        const distance = sideC / (Math.sqrt(disc) - sideB), entryAlong = along + directionAlong * distance;
        if (entryAlong >= -half && entryAlong <= half) return hitWithin(distance, limit);
    }
    return nearestOf(sphereDistance(ox, oy, oz, dx, dy, dz, limit, cx - ax * half, cy - ay * half, cz - az * half, reach),
        sphereDistance(ox, oy, oz, dx, dy, dz, limit, cx + ax * half, cy + ay * half, cz + az * half, reach));
}

export function writeCapsuleCastContact(capsules: ShapeRecords, capsule: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number,
                                        castRadius: number, distance: number, out: Float64Array): void {
    const c = capsules.boxes, o = capsule * BOX_STRIDE, axis = o + CAPSULE_AXIS, radius = capsules.radius[capsule];
    const x = ox + dx * distance, y = oy + dy * distance, z = oz + dz * distance;
    const s = closestParameterToPoint(c, o, x, y, z);
    const qx = c[o + BOX_CENTRE_X] + c[axis + AXIS_X] * s, qy = c[o + BOX_CENTRE_Y] + c[axis + AXIS_Y] * s, qz = c[o + BOX_CENTRE_Z] + c[axis + AXIS_Z] * s;
    let nx = x - qx, ny = y - qy, nz = z - qz;
    const length = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (length === 0) {
        nx = -dx;
        ny = -dy;
        nz = -dz;
    } else {
        nx /= length;
        ny /= length;
        nz /= length;
    }
    out[CONTACT_POINT_X] = qx + nx * radius;
    out[CONTACT_POINT_Y] = qy + ny * radius;
    out[CONTACT_POINT_Z] = qz + nz * radius;
    out[CONTACT_NORMAL_X] = nx;
    out[CONTACT_NORMAL_Y] = ny;
    out[CONTACT_NORMAL_Z] = nz;
}
