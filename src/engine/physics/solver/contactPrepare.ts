import {MAX_MANIFOLD_POINT_PAIRS} from "../contacts/contactManifolds";
import {INERTIA_STRIDE} from "./bodyInertia";
import {speedAlong, writeArmsAndMass, writeNormalCouplings} from "./contactJacobians";
import {
    ANCHOR_A,
    ANCHOR_B,
    APPROACH,
    BASE_SEPARATION,
    FIRST_TANGENT,
    FIRST_TANGENT_X,
    FIRST_TANGENT_Y,
    FIRST_TANGENT_Z,
    FRICTION,
    IMPULSE,
    MANIFOLD_FLOATS,
    MOST_IMPULSE,
    NORMAL,
    POINT_FLOATS,
    RESTITUTION,
    SECOND_TANGENT,
    SECOND_TANGENT_X,
    SECOND_TANGENT_Y,
    SECOND_TANGENT_Z,
    X,
    Y,
    Z,
} from "./contactRows";
import type {ContactRows} from "./contactRows";
import type {SolverBodies} from "./solverBodies";
import type {SolverContacts} from "./solverContacts";

const FLAT = 0;
const NO_IMPULSE = 0;
const XY_TANGENT_MIN_ABS_NORMAL_X = 0.5773502691896257;

function writeTangents(rows: Float64Array, o: number, nx: number, ny: number, nz: number, planar: boolean): void {
    let t1x = -ny, t1y = nx, t1z = FLAT, t2x = FLAT, t2y = FLAT, t2z = FLAT;
    if (!planar) {
        if (Math.abs(nx) >= XY_TANGENT_MIN_ABS_NORMAL_X) {
            const length = Math.sqrt(nx * nx + ny * ny);
            t1x = ny / length;
            t1y = -nx / length;
            t1z = FLAT;
        } else {
            const length = Math.sqrt(ny * ny + nz * nz);
            t1x = FLAT;
            t1y = nz / length;
            t1z = -ny / length;
        }
        t2x = ny * t1z - nz * t1y;
        t2y = nz * t1x - nx * t1z;
        t2z = nx * t1y - ny * t1x;
    }
    rows[o + FIRST_TANGENT_X] = t1x;
    rows[o + FIRST_TANGENT_Y] = t1y;
    rows[o + FIRST_TANGENT_Z] = t1z;
    rows[o + SECOND_TANGENT_X] = t2x;
    rows[o + SECOND_TANGENT_Y] = t2y;
    rows[o + SECOND_TANGENT_Z] = t2z;
}

export function prepareContacts(contacts: SolverContacts, bodies: SolverBodies, contactRows: ContactRows, planar: boolean): void {
    const manifolds = contacts.manifolds, rows = contactRows.points, manifoldRows = contactRows.manifolds, inertia = bodies.inverseInertia;
    for (let m = 0; m < manifolds.count; m++) {
        const a = contacts.bodyA[m], b = contacts.bodyB[m], mo = m * MANIFOLD_FLOATS;
        const nx = manifolds.normalX[m], ny = manifolds.normalY[m], nz = manifolds.normalZ[m];
        writeTangents(manifoldRows, mo, nx, ny, nz, planar);
        manifoldRows[mo + FRICTION] = Math.sqrt(bodies.friction[a] * bodies.friction[b]);
        manifoldRows[mo + RESTITUTION] = Math.max(bodies.restitution[a], bodies.restitution[b]);
        const t1x = manifoldRows[mo + FIRST_TANGENT_X], t1y = manifoldRows[mo + FIRST_TANGENT_Y], t1z = manifoldRows[mo + FIRST_TANGENT_Z];
        const t2x = manifoldRows[mo + SECOND_TANGENT_X], t2y = manifoldRows[mo + SECOND_TANGENT_Y], t2z = manifoldRows[mo + SECOND_TANGENT_Z];
        const inverseMassSum = bodies.inverseMass[a] + bodies.inverseMass[b];
        const ia = a * INERTIA_STRIDE, ib = b * INERTIA_STRIDE;
        const centreAX = bodies.centreX[a], centreAY = bodies.centreY[a], centreAZ = bodies.centreZ[a];
        const centreBX = bodies.centreX[b], centreBY = bodies.centreY[b], centreBZ = bodies.centreZ[b];
        const relativeX = bodies.velocityX[b] - bodies.velocityX[a], relativeY = bodies.velocityY[b] - bodies.velocityY[a];
        const relativeZ = bodies.velocityZ[b] - bodies.velocityZ[a];
        const angularAX = bodies.angularX[a], angularAY = bodies.angularY[a], angularAZ = bodies.angularZ[a];
        const angularBX = bodies.angularX[b], angularBY = bodies.angularY[b], angularBZ = bodies.angularZ[b];
        const first = manifolds.firstPoint[m], end = first + manifolds.pointCount[m];
        for (let p = first; p < end; p++) {
            const o = p * POINT_FLOATS, px = manifolds.pointX[p], py = manifolds.pointY[p], pz = manifolds.pointZ[p];
            const rAx = px - centreAX, rAy = py - centreAY, rAz = pz - centreAZ;
            const rBx = px - centreBX, rBy = py - centreBY, rBz = pz - centreBZ;
            rows[o + ANCHOR_A + X] = rAx;
            rows[o + ANCHOR_A + Y] = rAy;
            rows[o + ANCHOR_A + Z] = rAz;
            rows[o + ANCHOR_B + X] = rBx;
            rows[o + ANCHOR_B + Y] = rBy;
            rows[o + ANCHOR_B + Z] = rBz;
            writeArmsAndMass(rows, o + NORMAL, nx, ny, nz, rAx, rAy, rAz, rBx, rBy, rBz, inertia, ia, ib, inverseMassSum);
            writeArmsAndMass(rows, o + FIRST_TANGENT, t1x, t1y, t1z, rAx, rAy, rAz, rBx, rBy, rBz, inertia, ia, ib, inverseMassSum);
            if (!planar) writeArmsAndMass(rows, o + SECOND_TANGENT, t2x, t2y, t2z, rAx, rAy, rAz, rBx, rBy, rBz, inertia, ia, ib, inverseMassSum);
            rows[o + BASE_SEPARATION] = -manifolds.depth[p];
            rows[o + APPROACH] = speedAlong(rows, o + NORMAL, nx, ny, nz, relativeX, relativeY, relativeZ, angularAX, angularAY, angularAZ, angularBX, angularBY, angularBZ);
            rows[o + MOST_IMPULSE] = NO_IMPULSE;
            const fx = contacts.frictionX[p], fy = contacts.frictionY[p], fz = contacts.frictionZ[p];
            rows[o + NORMAL + IMPULSE] = contacts.normalImpulse[p];
            rows[o + FIRST_TANGENT + IMPULSE] = fx * t1x + fy * t1y + fz * t1z;
            rows[o + SECOND_TANGENT + IMPULSE] = planar ? NO_IMPULSE : fx * t2x + fy * t2y + fz * t2z;
        }
        writeNormalCouplings(contactRows.couplings, m * MAX_MANIFOLD_POINT_PAIRS, rows, first, end - first, inverseMassSum);
    }
}
