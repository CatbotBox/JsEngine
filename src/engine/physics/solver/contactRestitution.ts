import {pushAlong, velocityAlong} from "./contactJacobians";
import {APPROACH, IMPULSE, MANIFOLD_FLOATS, MASS, MOST_IMPULSE, NORMAL, POINT_FLOATS, RESTITUTION} from "./contactRows";
import type {ContactRows} from "./contactRows";
import type {SolverBodies} from "./solverBodies";
import type {SolverContacts} from "./solverContacts";

const NO_BOUNCE = 0;
const NO_IMPULSE = 0;

export function applyRestitution(contacts: SolverContacts, bodies: SolverBodies, contactRows: ContactRows, thresholdUnitsPerSecond: number): void {
    const manifolds = contacts.manifolds, rows = contactRows.points, manifoldRows = contactRows.manifolds;
    for (let m = 0; m < manifolds.count; m++) {
        const bounce = manifoldRows[m * MANIFOLD_FLOATS + RESTITUTION];
        if (bounce === NO_BOUNCE) continue;
        const a = contacts.bodyA[m], b = contacts.bodyB[m], bodyBMoves = bodies.isDynamic(b);
        const nx = manifolds.normalX[m], ny = manifolds.normalY[m], nz = manifolds.normalZ[m];
        const first = manifolds.firstPoint[m], end = first + manifolds.pointCount[m];
        for (let p = first; p < end; p++) {
            const o = p * POINT_FLOATS, on = o + NORMAL;
            if (rows[o + APPROACH] > -thresholdUnitsPerSecond || rows[o + MOST_IMPULSE] === NO_IMPULSE) continue;
            const old = rows[on + IMPULSE], speed = velocityAlong(bodies, rows, on, a, b, nx, ny, nz);
            const next = Math.max(old - rows[on + MASS] * (speed + bounce * rows[o + APPROACH]), NO_IMPULSE);
            rows[on + IMPULSE] = next;
            pushAlong(bodies, rows, on, a, b, bodyBMoves, next - old, nx, ny, nz);
        }
    }
}
