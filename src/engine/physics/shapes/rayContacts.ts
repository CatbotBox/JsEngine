import {AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z} from "../../datatypes/aabb";
import {alongAxis} from "../contacts/boxAxes";
import {AXIS_X, AXIS_Y, AXIS_Z, BOX_AXIS_0, BOX_AXIS_1, BOX_AXIS_2, BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z, BOX_HALF_0, BOX_HALF_1, BOX_HALF_2} from "./box";

export const CONTACT_POINT_X = 0, CONTACT_POINT_Y = 1, CONTACT_POINT_Z = 2;
export const CONTACT_NORMAL_X = 3, CONTACT_NORMAL_Y = 4, CONTACT_NORMAL_Z = 5;
export const CONTACT_FLOATS = 6;

const NO_AXIS = -1;

function entryAxis(px: number, py: number, pz: number, vx: number, vy: number, vz: number,
                   loX: number, loY: number, loZ: number, hiX: number, hiY: number, hiZ: number): number {
    let axis = NO_AXIS, latest = -Infinity;
    if (vx !== 0) {
        const entry = ((vx > 0 ? loX : hiX) - px) / vx;
        if (entry > latest) {
            latest = entry;
            axis = AXIS_X;
        }
    }
    if (vy !== 0) {
        const entry = ((vy > 0 ? loY : hiY) - py) / vy;
        if (entry > latest) {
            latest = entry;
            axis = AXIS_Y;
        }
    }
    if (vz !== 0) {
        const entry = ((vz > 0 ? loZ : hiZ) - pz) / vz;
        if (entry > latest) axis = AXIS_Z;
    }
    return axis;
}

function writeEntryNormal(px: number, py: number, pz: number, vx: number, vy: number, vz: number,
                          loX: number, loY: number, loZ: number, hiX: number, hiY: number, hiZ: number, out: Float64Array): void {
    const axis = entryAxis(px, py, pz, vx, vy, vz, loX, loY, loZ, hiX, hiY, hiZ);
    out[CONTACT_NORMAL_X] = axis === AXIS_X ? -Math.sign(vx) : 0;
    out[CONTACT_NORMAL_Y] = axis === AXIS_Y ? -Math.sign(vy) : 0;
    out[CONTACT_NORMAL_Z] = axis === AXIS_Z ? -Math.sign(vz) : 0;
}

function writeRoundedBoxContact(px: number, py: number, pz: number, vx: number, vy: number, vz: number, distance: number,
                                loX: number, loY: number, loZ: number, hiX: number, hiY: number, hiZ: number, out: Float64Array): void {
    const x = px + vx * distance, y = py + vy * distance, z = pz + vz * distance;
    const closestX = x < loX ? loX : x > hiX ? hiX : x, closestY = y < loY ? loY : y > hiY ? hiY : y, closestZ = z < loZ ? loZ : z > hiZ ? hiZ : z;
    const nx = x - closestX, ny = y - closestY, nz = z - closestZ, length = Math.sqrt(nx * nx + ny * ny + nz * nz);
    out[CONTACT_POINT_X] = closestX;
    out[CONTACT_POINT_Y] = closestY;
    out[CONTACT_POINT_Z] = closestZ;
    if (length === 0) {
        writeEntryNormal(px, py, pz, vx, vy, vz, loX, loY, loZ, hiX, hiY, hiZ, out);
        return;
    }
    out[CONTACT_NORMAL_X] = nx / length;
    out[CONTACT_NORMAL_Y] = ny / length;
    out[CONTACT_NORMAL_Z] = nz / length;
}

function writePointToWorld(box: Float64Array, offset: number, out: Float64Array): void {
    const a0 = offset + BOX_AXIS_0, a1 = offset + BOX_AXIS_1, a2 = offset + BOX_AXIS_2;
    const x = out[CONTACT_POINT_X], y = out[CONTACT_POINT_Y], z = out[CONTACT_POINT_Z];
    out[CONTACT_POINT_X] = box[offset + BOX_CENTRE_X] + box[a0 + AXIS_X] * x + box[a1 + AXIS_X] * y + box[a2 + AXIS_X] * z;
    out[CONTACT_POINT_Y] = box[offset + BOX_CENTRE_Y] + box[a0 + AXIS_Y] * x + box[a1 + AXIS_Y] * y + box[a2 + AXIS_Y] * z;
    out[CONTACT_POINT_Z] = box[offset + BOX_CENTRE_Z] + box[a0 + AXIS_Z] * x + box[a1 + AXIS_Z] * y + box[a2 + AXIS_Z] * z;
}

function writeNormalToWorld(box: Float64Array, offset: number, out: Float64Array): void {
    const a0 = offset + BOX_AXIS_0, a1 = offset + BOX_AXIS_1, a2 = offset + BOX_AXIS_2;
    const nx = out[CONTACT_NORMAL_X], ny = out[CONTACT_NORMAL_Y], nz = out[CONTACT_NORMAL_Z];
    out[CONTACT_NORMAL_X] = box[a0 + AXIS_X] * nx + box[a1 + AXIS_X] * ny + box[a2 + AXIS_X] * nz;
    out[CONTACT_NORMAL_Y] = box[a0 + AXIS_Y] * nx + box[a1 + AXIS_Y] * ny + box[a2 + AXIS_Y] * nz;
    out[CONTACT_NORMAL_Z] = box[a0 + AXIS_Z] * nx + box[a1 + AXIS_Z] * ny + box[a2 + AXIS_Z] * nz;
}

export function writeSphereContact(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, distance: number,
                                   cx: number, cy: number, cz: number, radius: number, out: Float64Array): void {
    let nx = ox + dx * distance - cx, ny = oy + dy * distance - cy, nz = oz + dz * distance - cz;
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
    out[CONTACT_POINT_X] = cx + nx * radius;
    out[CONTACT_POINT_Y] = cy + ny * radius;
    out[CONTACT_POINT_Z] = cz + nz * radius;
    out[CONTACT_NORMAL_X] = nx;
    out[CONTACT_NORMAL_Y] = ny;
    out[CONTACT_NORMAL_Z] = nz;
}

export function writeRayAabbContact(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, distance: number,
                                    bounds: Float64Array, offset: number, out: Float64Array): void {
    out[CONTACT_POINT_X] = ox + dx * distance;
    out[CONTACT_POINT_Y] = oy + dy * distance;
    out[CONTACT_POINT_Z] = oz + dz * distance;
    writeEntryNormal(ox, oy, oz, dx, dy, dz, bounds[offset + AABB_MIN_X], bounds[offset + AABB_MIN_Y], bounds[offset + AABB_MIN_Z],
        bounds[offset + AABB_MAX_X], bounds[offset + AABB_MAX_Y], bounds[offset + AABB_MAX_Z], out);
}

export function writeSphereCastAabbContact(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, radius: number, distance: number,
                                           bounds: Float64Array, offset: number, out: Float64Array): void {
    if (radius === 0) {
        writeRayAabbContact(ox, oy, oz, dx, dy, dz, distance, bounds, offset, out);
        return;
    }
    writeRoundedBoxContact(ox, oy, oz, dx, dy, dz, distance, bounds[offset + AABB_MIN_X], bounds[offset + AABB_MIN_Y], bounds[offset + AABB_MIN_Z],
        bounds[offset + AABB_MAX_X], bounds[offset + AABB_MAX_Y], bounds[offset + AABB_MAX_Z], out);
}

export function writeRayBoxContact(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, distance: number,
                                   box: Float64Array, offset: number, out: Float64Array): void {
    const rx = ox - box[offset + BOX_CENTRE_X], ry = oy - box[offset + BOX_CENTRE_Y], rz = oz - box[offset + BOX_CENTRE_Z];
    const a0 = offset + BOX_AXIS_0, a1 = offset + BOX_AXIS_1, a2 = offset + BOX_AXIS_2;
    const h0 = box[offset + BOX_HALF_0], h1 = box[offset + BOX_HALF_1], h2 = box[offset + BOX_HALF_2];
    writeEntryNormal(alongAxis(box, a0, rx, ry, rz), alongAxis(box, a1, rx, ry, rz), alongAxis(box, a2, rx, ry, rz),
        alongAxis(box, a0, dx, dy, dz), alongAxis(box, a1, dx, dy, dz), alongAxis(box, a2, dx, dy, dz), -h0, -h1, -h2, h0, h1, h2, out);
    writeNormalToWorld(box, offset, out);
    out[CONTACT_POINT_X] = ox + dx * distance;
    out[CONTACT_POINT_Y] = oy + dy * distance;
    out[CONTACT_POINT_Z] = oz + dz * distance;
}

export function writeSphereCastBoxContact(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, radius: number, distance: number,
                                          box: Float64Array, offset: number, out: Float64Array): void {
    if (radius === 0) {
        writeRayBoxContact(ox, oy, oz, dx, dy, dz, distance, box, offset, out);
        return;
    }
    const rx = ox - box[offset + BOX_CENTRE_X], ry = oy - box[offset + BOX_CENTRE_Y], rz = oz - box[offset + BOX_CENTRE_Z];
    const a0 = offset + BOX_AXIS_0, a1 = offset + BOX_AXIS_1, a2 = offset + BOX_AXIS_2;
    const h0 = box[offset + BOX_HALF_0], h1 = box[offset + BOX_HALF_1], h2 = box[offset + BOX_HALF_2];
    writeRoundedBoxContact(alongAxis(box, a0, rx, ry, rz), alongAxis(box, a1, rx, ry, rz), alongAxis(box, a2, rx, ry, rz),
        alongAxis(box, a0, dx, dy, dz), alongAxis(box, a1, dx, dy, dz), alongAxis(box, a2, dx, dy, dz), distance, -h0, -h1, -h2, h0, h1, h2, out);
    writePointToWorld(box, offset, out);
    writeNormalToWorld(box, offset, out);
}
