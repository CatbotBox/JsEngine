import {MAX_MANIFOLD_POINT_PAIRS} from "../contacts/contactManifolds";
import type {ContactManifolds} from "../contacts/contactManifolds";

export const X = 0, Y = 1, Z = 2;
export const ARM_A = 0, ARM_B = 3, TURN_A = 6, TURN_B = 9, MASS = 12, IMPULSE = 13;
export const NORMAL = 0, FIRST_TANGENT = 14, SECOND_TANGENT = 28;
export const ANCHOR_A = 42, ANCHOR_B = 45, BASE_SEPARATION = 48, APPROACH = 49, MOST_IMPULSE = 50;
export const POINT_FLOATS = 51;

export const FIRST_TANGENT_X = 0, FIRST_TANGENT_Y = 1, FIRST_TANGENT_Z = 2;
export const SECOND_TANGENT_X = 3, SECOND_TANGENT_Y = 4, SECOND_TANGENT_Z = 5;
export const FRICTION = 6, RESTITUTION = 7;
export const MANIFOLD_FLOATS = 8;

const GROWTH_FACTOR = 2;
const INITIAL_POINT_CAPACITY = 256;
const INITIAL_MANIFOLD_CAPACITY = 64;

export class ContactRows {
    public points: Float64Array = new Float64Array(INITIAL_POINT_CAPACITY * POINT_FLOATS);
    public manifolds: Float64Array = new Float64Array(INITIAL_MANIFOLD_CAPACITY * MANIFOLD_FLOATS);
    public couplings: Float64Array = new Float64Array(INITIAL_MANIFOLD_CAPACITY * MAX_MANIFOLD_POINT_PAIRS);

    public ensureCapacity(manifolds: ContactManifolds): void {
        const pointFloats = manifolds.pointTotal * POINT_FLOATS, manifoldFloats = manifolds.count * MANIFOLD_FLOATS;
        const couplingFloats = manifolds.count * MAX_MANIFOLD_POINT_PAIRS;
        if (pointFloats > this.points.length) this.points = new Float64Array(Math.max(pointFloats, this.points.length * GROWTH_FACTOR));
        if (manifoldFloats > this.manifolds.length) this.manifolds = new Float64Array(Math.max(manifoldFloats, this.manifolds.length * GROWTH_FACTOR));
        if (couplingFloats > this.couplings.length) this.couplings = new Float64Array(Math.max(couplingFloats, this.couplings.length * GROWTH_FACTOR));
    }
}
