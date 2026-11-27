import {AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z, AABB_STRIDE} from "../../src/engine/datatypes/aabb";

export const SHAPE_SPHERE = 0;
export const SHAPE_AABB = 1;

const INITIAL_CAPACITY = 256;
const GROWTH_FACTOR = 2;
const SMALLEST_POSITIVE_F32 = 1.401298464324817e-45;
const ONE_ULP_TOWARD_ZERO = -1, ONE_ULP_AWAY_FROM_ZERO = 1;

const f32Scratch = new Float32Array(1);
const f32BitsScratch = new Int32Array(f32Scratch.buffer);

function f32AtOrBelow(value: number): number {
    const rounded = Math.fround(value);
    if (rounded <= value) return rounded;
    if (rounded === 0) return -SMALLEST_POSITIVE_F32;
    f32Scratch[0] = rounded;
    f32BitsScratch[0] += rounded > 0 ? ONE_ULP_TOWARD_ZERO : ONE_ULP_AWAY_FROM_ZERO;
    return f32Scratch[0];
}

function f32AtOrAbove(value: number): number {
    return -f32AtOrBelow(-value);
}

function grownFloats(from: Float32Array, capacity: number) {
    const to = new Float32Array(capacity);
    to.set(from);
    return to;
}

function grownDoubles(from: Float64Array, capacity: number) {
    const to = new Float64Array(capacity);
    to.set(from);
    return to;
}

export class ColliderSet {
    public count = 0;
    public bounds = new Float64Array(INITIAL_CAPACITY * AABB_STRIDE);
    public x = new Float32Array(INITIAL_CAPACITY);
    public y = new Float32Array(INITIAL_CAPACITY);
    public z = new Float32Array(INITIAL_CAPACITY);
    public shape = new Uint8Array(INITIAL_CAPACITY);
    public radius = new Float32Array(INITIAL_CAPACITY);
    public halfX = new Float32Array(INITIAL_CAPACITY);
    public halfY = new Float32Array(INITIAL_CAPACITY);
    public halfZ = new Float32Array(INITIAL_CAPACITY);
    public respawned = new Int32Array(INITIAL_CAPACITY);
    public respawnedCount = 0;

    public addSphere(x: number, y: number, z: number, radius: number): number {
        const index = this.appended();
        this.shape[index] = SHAPE_SPHERE;
        this.radius[index] = radius;
        this.halfX[index] = radius;
        this.halfY[index] = radius;
        this.halfZ[index] = radius;
        this.moveTo(index, x, y, z);
        return index;
    }

    public addAabb(x: number, y: number, z: number, halfX: number, halfY: number, halfZ: number): number {
        const index = this.appended();
        this.shape[index] = SHAPE_AABB;
        this.radius[index] = 0;
        this.halfX[index] = halfX;
        this.halfY[index] = halfY;
        this.halfZ[index] = halfZ;
        this.moveTo(index, x, y, z);
        return index;
    }

    public moveTo(index: number, x: number, y: number, z: number): void {
        this.x[index] = x;
        this.y[index] = y;
        this.z[index] = z;
        const cx = this.x[index], cy = this.y[index], cz = this.z[index];
        const hx = this.halfX[index], hy = this.halfY[index], hz = this.halfZ[index];
        const o = index * AABB_STRIDE, bounds = this.bounds;
        bounds[o + AABB_MIN_X] = f32AtOrBelow(cx - hx);
        bounds[o + AABB_MIN_Y] = f32AtOrBelow(cy - hy);
        bounds[o + AABB_MIN_Z] = f32AtOrBelow(cz - hz);
        bounds[o + AABB_MAX_X] = f32AtOrAbove(cx + hx);
        bounds[o + AABB_MAX_Y] = f32AtOrAbove(cy + hy);
        bounds[o + AABB_MAX_Z] = f32AtOrAbove(cz + hz);
    }

    public markRespawned(index: number): void {
        this.respawned[this.respawnedCount++] = index;
    }

    public clearRespawned(): void {
        this.respawnedCount = 0;
    }

    private appended(): number {
        if (this.count === this.x.length) this.grow(this.x.length * GROWTH_FACTOR);
        return this.count++;
    }

    private grow(capacity: number): void {
        this.bounds = grownDoubles(this.bounds, capacity * AABB_STRIDE);
        this.x = grownFloats(this.x, capacity);
        this.y = grownFloats(this.y, capacity);
        this.z = grownFloats(this.z, capacity);
        this.radius = grownFloats(this.radius, capacity);
        this.halfX = grownFloats(this.halfX, capacity);
        this.halfY = grownFloats(this.halfY, capacity);
        this.halfZ = grownFloats(this.halfZ, capacity);
        const respawned = new Int32Array(capacity);
        respawned.set(this.respawned);
        this.respawned = respawned;
        const shape = new Uint8Array(capacity);
        shape.set(this.shape);
        this.shape = shape;
    }
}
