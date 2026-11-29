import {ContactManifolds} from "../contacts/contactManifolds";

const GROWTH_FACTOR = 2;
const NOT_FOUND = -1;
const NO_IMPULSE = 0;
const BEFORE = -1, SAME = 0, AFTER = 1;

function grownInts(from: Int32Array, length: number): Int32Array {
    const grown = new Int32Array(length);
    grown.set(from);
    return grown;
}

function grownFloats(from: Float64Array, length: number): Float64Array {
    const grown = new Float64Array(length);
    grown.set(from);
    return grown;
}

function order(first: number, second: number): number {
    return first < second ? BEFORE : first > second ? AFTER : SAME;
}

function keyOrder(a: SolverContacts, ia: number, b: SolverContacts, ib: number): number {
    return order(a.bodyA[ia], b.bodyA[ib]) || order(a.bodyB[ia], b.bodyB[ib]) || order(a.partA[ia], b.partA[ib]) || order(a.partB[ia], b.partB[ib]);
}

export class SolverContacts {
    public readonly manifolds = new ContactManifolds();
    public bodyA: Int32Array = new Int32Array(0);
    public bodyB: Int32Array = new Int32Array(0);
    public partA: Int32Array = new Int32Array(0);
    public partB: Int32Array = new Int32Array(0);
    public normalImpulse: Float64Array = new Float64Array(0);
    public frictionX: Float64Array = new Float64Array(0);
    public frictionY: Float64Array = new Float64Array(0);
    public frictionZ: Float64Array = new Float64Array(0);

    public get count(): number {
        return this.manifolds.count;
    }

    public clear(): void {
        this.manifolds.clear();
    }

    public keyManifold(manifold: number, bodyA: number, bodyB: number, partA: number, partB: number): void {
        if (manifold >= this.bodyA.length) this.growKeys(Math.max(manifold + 1, this.bodyA.length * GROWTH_FACTOR));
        this.bodyA[manifold] = bodyA;
        this.bodyB[manifold] = bodyB;
        this.partA[manifold] = partA;
        this.partB[manifold] = partB;
    }

    public warmStartFrom(previous: SolverContacts): void {
        this.ensurePointCapacity();
        const count = this.manifolds.count, previousCount = previous.manifolds.count;
        let match = 0;
        for (let m = 0; m < count; m++) {
            while (match < previousCount && keyOrder(previous, match, this, m) === BEFORE) match++;
            if (match < previousCount && keyOrder(previous, match, this, m) === SAME) this.copyImpulsesByFeature(m, previous, match++);
            else this.zeroImpulses(m);
        }
    }

    private copyImpulsesByFeature(manifold: number, previous: SolverContacts, previousManifold: number): void {
        const features = this.manifolds.feature, previousFeatures = previous.manifolds.feature;
        const first = this.manifolds.firstPoint[manifold], end = first + this.manifolds.pointCount[manifold];
        const previousFirst = previous.manifolds.firstPoint[previousManifold], previousEnd = previousFirst + previous.manifolds.pointCount[previousManifold];
        for (let point = first; point < end; point++) {
            const feature = features[point];
            let found = NOT_FOUND;
            for (let q = previousFirst; q < previousEnd; q++) {
                if (previousFeatures[q] !== feature) continue;
                found = q;
                break;
            }
            if (found === NOT_FOUND) this.zeroPoint(point);
            else this.copyPoint(point, previous, found);
        }
    }

    private zeroImpulses(manifold: number): void {
        const first = this.manifolds.firstPoint[manifold], end = first + this.manifolds.pointCount[manifold];
        for (let point = first; point < end; point++) this.zeroPoint(point);
    }

    private zeroPoint(point: number): void {
        this.normalImpulse[point] = NO_IMPULSE;
        this.frictionX[point] = NO_IMPULSE;
        this.frictionY[point] = NO_IMPULSE;
        this.frictionZ[point] = NO_IMPULSE;
    }

    private copyPoint(point: number, previous: SolverContacts, previousPoint: number): void {
        this.normalImpulse[point] = previous.normalImpulse[previousPoint];
        this.frictionX[point] = previous.frictionX[previousPoint];
        this.frictionY[point] = previous.frictionY[previousPoint];
        this.frictionZ[point] = previous.frictionZ[previousPoint];
    }

    private ensurePointCapacity(): void {
        const needed = this.manifolds.pointTotal;
        if (needed <= this.normalImpulse.length) return;
        const capacity = Math.max(needed, this.normalImpulse.length * GROWTH_FACTOR);
        this.normalImpulse = grownFloats(this.normalImpulse, capacity);
        this.frictionX = grownFloats(this.frictionX, capacity);
        this.frictionY = grownFloats(this.frictionY, capacity);
        this.frictionZ = grownFloats(this.frictionZ, capacity);
    }

    private growKeys(capacity: number): void {
        this.bodyA = grownInts(this.bodyA, capacity);
        this.bodyB = grownInts(this.bodyB, capacity);
        this.partA = grownInts(this.partA, capacity);
        this.partB = grownInts(this.partB, capacity);
    }
}
