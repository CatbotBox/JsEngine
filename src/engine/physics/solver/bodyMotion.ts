import type {BodyDeltas} from "./bodyDeltas";
import type {SolverBodies} from "./solverBodies";

const UNDAMPED = 1;
const STILL = 0;

export function integrateVelocities(bodies: SolverBodies, slots: Int32Array, count: number, gravityX: number, gravityY: number, gravityZ: number,
                                    seconds: number, planar: boolean): void {
    for (let k = 0; k < count; k++) {
        const slot = slots[k], gravityStep = bodies.gravityFactor[slot] * seconds;
        const damping = UNDAMPED / (UNDAMPED + seconds * bodies.linearDampingPerSecond[slot]);
        bodies.velocityX[slot] = (bodies.velocityX[slot] + gravityX * gravityStep) * damping;
        bodies.velocityY[slot] = (bodies.velocityY[slot] + gravityY * gravityStep) * damping;
        const angularDamping = UNDAMPED / (UNDAMPED + seconds * bodies.angularDampingPerSecond[slot]);
        bodies.angularZ[slot] *= angularDamping;
        if (planar) continue;
        bodies.velocityZ[slot] = (bodies.velocityZ[slot] + gravityZ * gravityStep) * damping;
        bodies.angularX[slot] *= angularDamping;
        bodies.angularY[slot] *= angularDamping;
    }
}

export function integrateDeltas(bodies: SolverBodies, deltas: BodyDeltas, slots: Int32Array, count: number, seconds: number): void {
    for (let k = 0; k < count; k++) {
        const slot = slots[k];
        deltas.move(slot, bodies.velocityX[slot] * seconds, bodies.velocityY[slot] * seconds, bodies.velocityZ[slot] * seconds);
        const wx = bodies.angularX[slot], wy = bodies.angularY[slot], wz = bodies.angularZ[slot];
        if (wx !== STILL || wy !== STILL || wz !== STILL) deltas.turn(slot, wx * seconds, wy * seconds, wz * seconds);
    }
}
