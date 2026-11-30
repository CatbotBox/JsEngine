import {speedAlong} from "./contactJacobians";
import {
    FIRST_TANGENT,
    FIRST_TANGENT_X,
    FIRST_TANGENT_Y,
    FIRST_TANGENT_Z,
    FRICTION,
    IMPULSE,
    MANIFOLD_FLOATS,
    MASS,
    NORMAL,
    POINT_FLOATS,
    SECOND_TANGENT,
    SECOND_TANGENT_X,
    SECOND_TANGENT_Y,
    SECOND_TANGENT_Z,
    TURN_A,
    TURN_B,
    X,
    Y,
    Z,
} from "./contactRows";
import type {ContactRows} from "./contactRows";
import type {CoupledNormals} from "./coupledNormals";
import type {SolverBodies} from "./solverBodies";
import type {SolverContacts} from "./solverContacts";

function clampPlanarFriction(rows: Float64Array, o1: number, limit: number, speed1: number): void {
    const next1 = rows[o1 + IMPULSE] - speed1 * rows[o1 + MASS];
    rows[o1 + IMPULSE] = Math.max(-limit, Math.min(next1, limit));
}

function clampFriction(rows: Float64Array, o1: number, o2: number, limit: number, speed1: number, speed2: number): void {
    let next1 = rows[o1 + IMPULSE] - speed1 * rows[o1 + MASS], next2 = rows[o2 + IMPULSE] - speed2 * rows[o2 + MASS];
    const lengthSquared = next1 * next1 + next2 * next2;
    if (lengthSquared > limit * limit) {
        const scale = limit / Math.sqrt(lengthSquared);
        next1 *= scale;
        next2 *= scale;
    }
    rows[o1 + IMPULSE] = next1;
    rows[o2 + IMPULSE] = next2;
}

export function warmStart(contacts: SolverContacts, bodies: SolverBodies, contactRows: ContactRows, planar: boolean): void {
    const manifolds = contacts.manifolds, rows = contactRows.points, manifoldRows = contactRows.manifolds;
    const velocityX = bodies.velocityX, velocityY = bodies.velocityY, velocityZ = bodies.velocityZ;
    const angularX = bodies.angularX, angularY = bodies.angularY, angularZ = bodies.angularZ;
    for (let m = 0; m < manifolds.count; m++) {
        const a = contacts.bodyA[m], b = contacts.bodyB[m], bodyBMoves = bodies.isDynamic(b), mo = m * MANIFOLD_FLOATS;
        const inverseMassA = bodies.inverseMass[a], inverseMassB = bodies.inverseMass[b];
        const nx = manifolds.normalX[m], ny = manifolds.normalY[m], nz = manifolds.normalZ[m];
        const t1x = manifoldRows[mo + FIRST_TANGENT_X], t1y = manifoldRows[mo + FIRST_TANGENT_Y], t1z = manifoldRows[mo + FIRST_TANGENT_Z];
        const t2x = manifoldRows[mo + SECOND_TANGENT_X], t2y = manifoldRows[mo + SECOND_TANGENT_Y], t2z = manifoldRows[mo + SECOND_TANGENT_Z];
        let vax = velocityX[a], vay = velocityY[a], vaz = velocityZ[a], wax = angularX[a], way = angularY[a], waz = angularZ[a];
        let vbx = velocityX[b], vby = velocityY[b], vbz = velocityZ[b], wbx = angularX[b], wby = angularY[b], wbz = angularZ[b];
        const first = manifolds.firstPoint[m], end = first + manifolds.pointCount[m];
        for (let p = first; p < end; p++) {
            const on = p * POINT_FLOATS + NORMAL, o1 = p * POINT_FLOATS + FIRST_TANGENT, o2 = p * POINT_FLOATS + SECOND_TANGENT;
            const normal = rows[on + IMPULSE], tangent1 = rows[o1 + IMPULSE];
            const normalA = inverseMassA * normal, tangent1A = inverseMassA * tangent1;
            vax = vax - normalA * nx - tangent1A * t1x;
            vay = vay - normalA * ny - tangent1A * t1y;
            vaz = vaz - normalA * nz - tangent1A * t1z;
            wax = wax - normal * rows[on + TURN_A + X] - tangent1 * rows[o1 + TURN_A + X];
            way = way - normal * rows[on + TURN_A + Y] - tangent1 * rows[o1 + TURN_A + Y];
            waz = waz - normal * rows[on + TURN_A + Z] - tangent1 * rows[o1 + TURN_A + Z];
            if (bodyBMoves) {
                const normalB = inverseMassB * normal, tangent1B = inverseMassB * tangent1;
                vbx = vbx + normalB * nx + tangent1B * t1x;
                vby = vby + normalB * ny + tangent1B * t1y;
                vbz = vbz + normalB * nz + tangent1B * t1z;
                wbx = wbx + normal * rows[on + TURN_B + X] + tangent1 * rows[o1 + TURN_B + X];
                wby = wby + normal * rows[on + TURN_B + Y] + tangent1 * rows[o1 + TURN_B + Y];
                wbz = wbz + normal * rows[on + TURN_B + Z] + tangent1 * rows[o1 + TURN_B + Z];
            }
            if (planar) continue;
            const tangent2 = rows[o2 + IMPULSE], tangent2A = inverseMassA * tangent2;
            vax -= tangent2A * t2x;
            vay -= tangent2A * t2y;
            vaz -= tangent2A * t2z;
            wax -= tangent2 * rows[o2 + TURN_A + X];
            way -= tangent2 * rows[o2 + TURN_A + Y];
            waz -= tangent2 * rows[o2 + TURN_A + Z];
            if (!bodyBMoves) continue;
            const tangent2B = inverseMassB * tangent2;
            vbx += tangent2B * t2x;
            vby += tangent2B * t2y;
            vbz += tangent2B * t2z;
            wbx += tangent2 * rows[o2 + TURN_B + X];
            wby += tangent2 * rows[o2 + TURN_B + Y];
            wbz += tangent2 * rows[o2 + TURN_B + Z];
        }
        bodies.setVelocity(a, vax, vay, vaz);
        bodies.setAngularVelocity(a, wax, way, waz);
        if (!bodyBMoves) continue;
        bodies.setVelocity(b, vbx, vby, vbz);
        bodies.setAngularVelocity(b, wbx, wby, wbz);
    }
}

export function solveNormalsAndFriction(contacts: SolverContacts, bodies: SolverBodies, contactRows: ContactRows, normals: CoupledNormals, m: number, planar: boolean): void {
    const manifolds = contacts.manifolds, rows = contactRows.points, manifoldRows = contactRows.manifolds, speeds = normals.speeds, changes = normals.changes;
    const a = contacts.bodyA[m], b = contacts.bodyB[m], bodyBMoves = bodies.isDynamic(b), mo = m * MANIFOLD_FLOATS;
    const inverseMassA = bodies.inverseMass[a], inverseMassB = bodies.inverseMass[b];
    const nx = manifolds.normalX[m], ny = manifolds.normalY[m], nz = manifolds.normalZ[m];
    const t1x = manifoldRows[mo + FIRST_TANGENT_X], t1y = manifoldRows[mo + FIRST_TANGENT_Y], t1z = manifoldRows[mo + FIRST_TANGENT_Z];
    const t2x = manifoldRows[mo + SECOND_TANGENT_X], t2y = manifoldRows[mo + SECOND_TANGENT_Y], t2z = manifoldRows[mo + SECOND_TANGENT_Z];
    const friction = manifoldRows[mo + FRICTION];
    let vax = bodies.velocityX[a], vay = bodies.velocityY[a], vaz = bodies.velocityZ[a], wax = bodies.angularX[a], way = bodies.angularY[a], waz = bodies.angularZ[a];
    let vbx = bodies.velocityX[b], vby = bodies.velocityY[b], vbz = bodies.velocityZ[b], wbx = bodies.angularX[b], wby = bodies.angularY[b], wbz = bodies.angularZ[b];
    const first = manifolds.firstPoint[m], count = manifolds.pointCount[m], end = first + count;
    for (let i = 0; i < count; i++) {
        speeds[i] = speedAlong(rows, (first + i) * POINT_FLOATS + NORMAL, nx, ny, nz, vbx - vax, vby - vay, vbz - vaz, wax, way, waz, wbx, wby, wbz) + normals.bias[i];
    }
    normals.relax(contactRows, m, first, count);
    for (let i = 0; i < count; i++) {
        const on = (first + i) * POINT_FLOATS + NORMAL, change = changes[i], changeA = inverseMassA * change;
        vax -= changeA * nx;
        vay -= changeA * ny;
        vaz -= changeA * nz;
        wax -= change * rows[on + TURN_A + X];
        way -= change * rows[on + TURN_A + Y];
        waz -= change * rows[on + TURN_A + Z];
        if (!bodyBMoves) continue;
        const changeB = inverseMassB * change;
        vbx += changeB * nx;
        vby += changeB * ny;
        vbz += changeB * nz;
        wbx += change * rows[on + TURN_B + X];
        wby += change * rows[on + TURN_B + Y];
        wbz += change * rows[on + TURN_B + Z];
    }
    for (let p = first; p < end; p++) {
        const o = p * POINT_FLOATS, o1 = o + FIRST_TANGENT, o2 = o + SECOND_TANGENT, limit = friction * rows[o + NORMAL + IMPULSE];
        const old1 = rows[o1 + IMPULSE], old2 = rows[o2 + IMPULSE];
        const speed1 = speedAlong(rows, o1, t1x, t1y, t1z, vbx - vax, vby - vay, vbz - vaz, wax, way, waz, wbx, wby, wbz);
        if (planar) clampPlanarFriction(rows, o1, limit, speed1);
        else clampFriction(rows, o1, o2, limit, speed1, speedAlong(rows, o2, t2x, t2y, t2z, vbx - vax, vby - vay, vbz - vaz, wax, way, waz, wbx, wby, wbz));
        const change1 = rows[o1 + IMPULSE] - old1, change1A = inverseMassA * change1;
        vax -= change1A * t1x;
        vay -= change1A * t1y;
        vaz -= change1A * t1z;
        wax -= change1 * rows[o1 + TURN_A + X];
        way -= change1 * rows[o1 + TURN_A + Y];
        waz -= change1 * rows[o1 + TURN_A + Z];
        if (bodyBMoves) {
            const change1B = inverseMassB * change1;
            vbx += change1B * t1x;
            vby += change1B * t1y;
            vbz += change1B * t1z;
            wbx += change1 * rows[o1 + TURN_B + X];
            wby += change1 * rows[o1 + TURN_B + Y];
            wbz += change1 * rows[o1 + TURN_B + Z];
        }
        if (planar) continue;
        const change2 = rows[o2 + IMPULSE] - old2, change2A = inverseMassA * change2;
        vax -= change2A * t2x;
        vay -= change2A * t2y;
        vaz -= change2A * t2z;
        wax -= change2 * rows[o2 + TURN_A + X];
        way -= change2 * rows[o2 + TURN_A + Y];
        waz -= change2 * rows[o2 + TURN_A + Z];
        if (!bodyBMoves) continue;
        const change2B = inverseMassB * change2;
        vbx += change2B * t2x;
        vby += change2B * t2y;
        vbz += change2B * t2z;
        wbx += change2 * rows[o2 + TURN_B + X];
        wby += change2 * rows[o2 + TURN_B + Y];
        wbz += change2 * rows[o2 + TURN_B + Z];
    }
    bodies.setVelocity(a, vax, vay, vaz);
    bodies.setAngularVelocity(a, wax, way, waz);
    if (!bodyBMoves) return;
    bodies.setVelocity(b, vbx, vby, vbz);
    bodies.setAngularVelocity(b, wbx, wby, wbz);
}

export function storeImpulses(contacts: SolverContacts, contactRows: ContactRows): void {
    const manifolds = contacts.manifolds, rows = contactRows.points, manifoldRows = contactRows.manifolds;
    for (let m = 0; m < manifolds.count; m++) {
        const mo = m * MANIFOLD_FLOATS;
        const t1x = manifoldRows[mo + FIRST_TANGENT_X], t1y = manifoldRows[mo + FIRST_TANGENT_Y], t1z = manifoldRows[mo + FIRST_TANGENT_Z];
        const t2x = manifoldRows[mo + SECOND_TANGENT_X], t2y = manifoldRows[mo + SECOND_TANGENT_Y], t2z = manifoldRows[mo + SECOND_TANGENT_Z];
        const first = manifolds.firstPoint[m], end = first + manifolds.pointCount[m];
        for (let p = first; p < end; p++) {
            const o = p * POINT_FLOATS, f1 = rows[o + FIRST_TANGENT + IMPULSE], f2 = rows[o + SECOND_TANGENT + IMPULSE];
            contacts.normalImpulse[p] = rows[o + NORMAL + IMPULSE];
            contacts.frictionX[p] = f1 * t1x + f2 * t2x;
            contacts.frictionY[p] = f1 * t1y + f2 * t2y;
            contacts.frictionZ[p] = f1 * t1z + f2 * t2z;
        }
    }
}
