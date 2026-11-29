import {pushAlong, velocityAlong} from "./contactJacobians";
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
} from "./contactRows";
import type {ContactRows} from "./contactRows";
import type {SolverBodies} from "./solverBodies";
import type {SolverContacts} from "./solverContacts";

export function warmStart(contacts: SolverContacts, bodies: SolverBodies, contactRows: ContactRows, planar: boolean): void {
    const manifolds = contacts.manifolds, rows = contactRows.points, manifoldRows = contactRows.manifolds;
    for (let m = 0; m < manifolds.count; m++) {
        const a = contacts.bodyA[m], b = contacts.bodyB[m], bodyBMoves = bodies.isDynamic(b), mo = m * MANIFOLD_FLOATS;
        const nx = manifolds.normalX[m], ny = manifolds.normalY[m], nz = manifolds.normalZ[m];
        const t1x = manifoldRows[mo + FIRST_TANGENT_X], t1y = manifoldRows[mo + FIRST_TANGENT_Y], t1z = manifoldRows[mo + FIRST_TANGENT_Z];
        const t2x = manifoldRows[mo + SECOND_TANGENT_X], t2y = manifoldRows[mo + SECOND_TANGENT_Y], t2z = manifoldRows[mo + SECOND_TANGENT_Z];
        const first = manifolds.firstPoint[m], end = first + manifolds.pointCount[m];
        for (let p = first; p < end; p++) {
            const o = p * POINT_FLOATS;
            pushAlong(bodies, rows, o + NORMAL, a, b, bodyBMoves, rows[o + NORMAL + IMPULSE], nx, ny, nz);
            pushAlong(bodies, rows, o + FIRST_TANGENT, a, b, bodyBMoves, rows[o + FIRST_TANGENT + IMPULSE], t1x, t1y, t1z);
            if (!planar) pushAlong(bodies, rows, o + SECOND_TANGENT, a, b, bodyBMoves, rows[o + SECOND_TANGENT + IMPULSE], t2x, t2y, t2z);
        }
    }
}

export function solveFriction(contacts: SolverContacts, bodies: SolverBodies, contactRows: ContactRows, m: number, planar: boolean): void {
    const manifolds = contacts.manifolds, rows = contactRows.points, manifoldRows = contactRows.manifolds;
    const a = contacts.bodyA[m], b = contacts.bodyB[m], bodyBMoves = bodies.isDynamic(b), mo = m * MANIFOLD_FLOATS;
    const t1x = manifoldRows[mo + FIRST_TANGENT_X], t1y = manifoldRows[mo + FIRST_TANGENT_Y], t1z = manifoldRows[mo + FIRST_TANGENT_Z];
    const t2x = manifoldRows[mo + SECOND_TANGENT_X], t2y = manifoldRows[mo + SECOND_TANGENT_Y], t2z = manifoldRows[mo + SECOND_TANGENT_Z];
    const friction = manifoldRows[mo + FRICTION];
    const first = manifolds.firstPoint[m], end = first + manifolds.pointCount[m];
    for (let p = first; p < end; p++) {
        const o = p * POINT_FLOATS, limit = friction * rows[o + NORMAL + IMPULSE];
        const o1 = o + FIRST_TANGENT, old1 = rows[o1 + IMPULSE];
        let next1 = old1 - velocityAlong(bodies, rows, o1, a, b, t1x, t1y, t1z) * rows[o1 + MASS];
        if (planar) {
            next1 = Math.max(-limit, Math.min(next1, limit));
            rows[o1 + IMPULSE] = next1;
            pushAlong(bodies, rows, o1, a, b, bodyBMoves, next1 - old1, t1x, t1y, t1z);
            continue;
        }
        const o2 = o + SECOND_TANGENT, old2 = rows[o2 + IMPULSE];
        let next2 = old2 - velocityAlong(bodies, rows, o2, a, b, t2x, t2y, t2z) * rows[o2 + MASS];
        const lengthSquared = next1 * next1 + next2 * next2;
        if (lengthSquared > limit * limit) {
            const scale = limit / Math.sqrt(lengthSquared);
            next1 *= scale;
            next2 *= scale;
        }
        rows[o1 + IMPULSE] = next1;
        rows[o2 + IMPULSE] = next2;
        pushAlong(bodies, rows, o1, a, b, bodyBMoves, next1 - old1, t1x, t1y, t1z);
        pushAlong(bodies, rows, o2, a, b, bodyBMoves, next2 - old2, t2x, t2y, t2z);
    }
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
