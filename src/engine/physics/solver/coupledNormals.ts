import {MAX_MANIFOLD_POINT_PAIRS, MAX_MANIFOLD_POINTS} from "../contacts/contactManifolds";
import {pushAlong, velocityAlong} from "./contactJacobians";
import {IMPULSE, MASS, MOST_IMPULSE, NORMAL, POINT_FLOATS} from "./contactRows";
import type {ContactRows} from "./contactRows";
import type {SolverBodies} from "./solverBodies";
import type {SolverContacts} from "./solverContacts";

const NO_IMPULSE = 0;
const WHOLE = 1;
const MANIFOLD_NORMAL_PASSES = 8;

export class CoupledNormals {
    public readonly bias = new Float64Array(MAX_MANIFOLD_POINTS);
    public readonly massScale = new Float64Array(MAX_MANIFOLD_POINTS);
    public readonly impulseScale = new Float64Array(MAX_MANIFOLD_POINTS);
    private readonly speeds = new Float64Array(MAX_MANIFOLD_POINTS);
    private readonly impulses = new Float64Array(MAX_MANIFOLD_POINTS);
    private readonly startImpulses = new Float64Array(MAX_MANIFOLD_POINTS);
    private readonly scaledMasses = new Float64Array(MAX_MANIFOLD_POINTS);
    private readonly kept = new Float64Array(MAX_MANIFOLD_POINTS);

    public solve(contacts: SolverContacts, bodies: SolverBodies, contactRows: ContactRows, m: number): void {
        const manifolds = contacts.manifolds, rows = contactRows.points, couplings = contactRows.couplings;
        const a = contacts.bodyA[m], b = contacts.bodyB[m], bodyBMoves = bodies.isDynamic(b);
        const nx = manifolds.normalX[m], ny = manifolds.normalY[m], nz = manifolds.normalZ[m];
        const speeds = this.speeds, impulses = this.impulses, startImpulses = this.startImpulses, scaledMasses = this.scaledMasses, kept = this.kept;
        const first = manifolds.firstPoint[m], count = manifolds.pointCount[m], start = m * MAX_MANIFOLD_POINT_PAIRS;
        for (let i = 0; i < count; i++) {
            const on = (first + i) * POINT_FLOATS + NORMAL;
            speeds[i] = velocityAlong(bodies, rows, on, a, b, nx, ny, nz) + this.bias[i];
            impulses[i] = startImpulses[i] = rows[on + IMPULSE];
            scaledMasses[i] = rows[on + MASS] * this.massScale[i];
            kept[i] = WHOLE - this.impulseScale[i];
        }
        for (let pass = 0; pass < MANIFOLD_NORMAL_PASSES; pass++) {
            for (let i = 0; i < count; i++) {
                const old = impulses[i], next = Math.max(kept[i] * old - scaledMasses[i] * speeds[i], NO_IMPULSE), change = next - old;
                if (change === NO_IMPULSE) continue;
                impulses[i] = next;
                const column = start + i;
                for (let j = 0; j < count; j++) speeds[j] += couplings[column + j * MAX_MANIFOLD_POINTS] * change;
            }
        }
        for (let i = 0; i < count; i++) {
            const o = (first + i) * POINT_FLOATS, on = o + NORMAL, impulse = impulses[i];
            rows[on + IMPULSE] = impulse;
            if (impulse > rows[o + MOST_IMPULSE]) rows[o + MOST_IMPULSE] = impulse;
            pushAlong(bodies, rows, on, a, b, bodyBMoves, impulse - startImpulses[i], nx, ny, nz);
        }
    }
}
