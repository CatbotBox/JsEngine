import {MAX_MANIFOLD_POINTS} from "../contacts/contactManifolds";
import {INERTIA_XX, INERTIA_XY, INERTIA_XZ, INERTIA_YX, INERTIA_YY, INERTIA_YZ, INERTIA_ZX, INERTIA_ZY, INERTIA_ZZ} from "./bodyInertia";
import {ARM_A, ARM_B, MASS, NORMAL, POINT_FLOATS, TURN_A, TURN_B, X, Y, Z} from "./contactRows";
import type {SolverBodies} from "./solverBodies";

const NO_MASS = 0;

export function writeArmsAndMass(rows: Float64Array, o: number, dx: number, dy: number, dz: number, rAx: number, rAy: number, rAz: number,
                                 rBx: number, rBy: number, rBz: number, inertia: Float64Array, ia: number, ib: number, inverseMassSum: number): void {
    const ax = rAy * dz - rAz * dy, ay = rAz * dx - rAx * dz, az = rAx * dy - rAy * dx;
    const bx = rBy * dz - rBz * dy, by = rBz * dx - rBx * dz, bz = rBx * dy - rBy * dx;
    const tax = inertia[ia + INERTIA_XX] * ax + inertia[ia + INERTIA_XY] * ay + inertia[ia + INERTIA_XZ] * az;
    const tay = inertia[ia + INERTIA_YX] * ax + inertia[ia + INERTIA_YY] * ay + inertia[ia + INERTIA_YZ] * az;
    const taz = inertia[ia + INERTIA_ZX] * ax + inertia[ia + INERTIA_ZY] * ay + inertia[ia + INERTIA_ZZ] * az;
    const tbx = inertia[ib + INERTIA_XX] * bx + inertia[ib + INERTIA_XY] * by + inertia[ib + INERTIA_XZ] * bz;
    const tby = inertia[ib + INERTIA_YX] * bx + inertia[ib + INERTIA_YY] * by + inertia[ib + INERTIA_YZ] * bz;
    const tbz = inertia[ib + INERTIA_ZX] * bx + inertia[ib + INERTIA_ZY] * by + inertia[ib + INERTIA_ZZ] * bz;
    rows[o + ARM_A + X] = ax;
    rows[o + ARM_A + Y] = ay;
    rows[o + ARM_A + Z] = az;
    rows[o + ARM_B + X] = bx;
    rows[o + ARM_B + Y] = by;
    rows[o + ARM_B + Z] = bz;
    rows[o + TURN_A + X] = tax;
    rows[o + TURN_A + Y] = tay;
    rows[o + TURN_A + Z] = taz;
    rows[o + TURN_B + X] = tbx;
    rows[o + TURN_B + Y] = tby;
    rows[o + TURN_B + Z] = tbz;
    const stiffness = inverseMassSum + ax * tax + ay * tay + az * taz + bx * tbx + by * tby + bz * tbz;
    rows[o + MASS] = stiffness > NO_MASS ? 1 / stiffness : NO_MASS;
}

export function speedAlong(rows: Float64Array, o: number, dx: number, dy: number, dz: number, relativeX: number, relativeY: number, relativeZ: number,
                           angularAX: number, angularAY: number, angularAZ: number, angularBX: number, angularBY: number, angularBZ: number): number {
    const linear = relativeX * dx + relativeY * dy + relativeZ * dz;
    const turnB = angularBX * rows[o + ARM_B + X] + angularBY * rows[o + ARM_B + Y] + angularBZ * rows[o + ARM_B + Z];
    const turnA = angularAX * rows[o + ARM_A + X] + angularAY * rows[o + ARM_A + Y] + angularAZ * rows[o + ARM_A + Z];
    return linear + turnB - turnA;
}

export function velocityAlong(bodies: SolverBodies, rows: Float64Array, o: number, a: number, b: number, dx: number, dy: number, dz: number): number {
    return speedAlong(rows, o, dx, dy, dz, bodies.velocityX[b] - bodies.velocityX[a], bodies.velocityY[b] - bodies.velocityY[a], bodies.velocityZ[b] - bodies.velocityZ[a],
        bodies.angularX[a], bodies.angularY[a], bodies.angularZ[a], bodies.angularX[b], bodies.angularY[b], bodies.angularZ[b]);
}

export function pushAlong(bodies: SolverBodies, rows: Float64Array, o: number, a: number, b: number, bodyBMoves: boolean,
                          impulse: number, dx: number, dy: number, dz: number): void {
    const linearA = bodies.inverseMass[a] * impulse;
    bodies.velocityX[a] -= linearA * dx;
    bodies.velocityY[a] -= linearA * dy;
    bodies.velocityZ[a] -= linearA * dz;
    bodies.angularX[a] -= impulse * rows[o + TURN_A + X];
    bodies.angularY[a] -= impulse * rows[o + TURN_A + Y];
    bodies.angularZ[a] -= impulse * rows[o + TURN_A + Z];
    if (!bodyBMoves) return;
    const linearB = bodies.inverseMass[b] * impulse;
    bodies.velocityX[b] += linearB * dx;
    bodies.velocityY[b] += linearB * dy;
    bodies.velocityZ[b] += linearB * dz;
    bodies.angularX[b] += impulse * rows[o + TURN_B + X];
    bodies.angularY[b] += impulse * rows[o + TURN_B + Y];
    bodies.angularZ[b] += impulse * rows[o + TURN_B + Z];
}

export function writeNormalCouplings(couplings: Float64Array, start: number, rows: Float64Array, first: number, count: number, inverseMassSum: number): void {
    for (let i = 0; i < count; i++) {
        const oi = (first + i) * POINT_FLOATS + NORMAL;
        for (let j = 0; j < count; j++) {
            const oj = (first + j) * POINT_FLOATS + NORMAL;
            couplings[start + i * MAX_MANIFOLD_POINTS + j] = inverseMassSum
                + rows[oi + ARM_A + X] * rows[oj + TURN_A + X] + rows[oi + ARM_A + Y] * rows[oj + TURN_A + Y] + rows[oi + ARM_A + Z] * rows[oj + TURN_A + Z]
                + rows[oi + ARM_B + X] * rows[oj + TURN_B + X] + rows[oi + ARM_B + Y] * rows[oj + TURN_B + Y] + rows[oi + ARM_B + Z] * rows[oj + TURN_B + Z];
        }
    }
}
