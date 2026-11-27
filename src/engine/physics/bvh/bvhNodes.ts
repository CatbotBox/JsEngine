import {AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z, AABB_STRIDE} from "../../datatypes/aabb";

export const NO_CHILD = -1;
const SURFACE_AREA_FACTOR = 2;
const EMPTY_AREA = 0;
const INITIAL_CAPACITY = 1024;

function surfaceArea(bounds: Float64Array, node: number): number {
    const o = node * AABB_STRIDE;
    const x = bounds[o + AABB_MAX_X] - bounds[o + AABB_MIN_X];
    const y = bounds[o + AABB_MAX_Y] - bounds[o + AABB_MIN_Y];
    const z = bounds[o + AABB_MAX_Z] - bounds[o + AABB_MIN_Z];
    if (x < 0 || y < 0 || z < 0) return EMPTY_AREA;
    return SURFACE_AREA_FACTOR * (x * y + y * z + z * x);
}

export class BvhNodes {
    public count = 0;
    public bounds = new Float64Array(INITIAL_CAPACITY * AABB_STRIDE);
    public left = new Int32Array(INITIAL_CAPACITY);
    public right = new Int32Array(INITIAL_CAPACITY);
    public item = new Int32Array(INITIAL_CAPACITY);
    public area = new Float64Array(INITIAL_CAPACITY);

    public reset(capacity: number): void {
        this.count = 0;
        if (capacity <= this.left.length) return;
        this.bounds = new Float64Array(capacity * AABB_STRIDE);
        this.left = new Int32Array(capacity);
        this.right = new Int32Array(capacity);
        this.item = new Int32Array(capacity);
        this.area = new Float64Array(capacity);
    }

    public addLeaf(item: number, itemBounds: Float64Array): number {
        const node = this.count++;
        this.left[node] = NO_CHILD;
        this.right[node] = NO_CHILD;
        this.item[node] = item;
        this.writeLeafBounds(node, itemBounds);
        return node;
    }

    public addParent(left: number, right: number): number {
        const node = this.count++;
        this.left[node] = left;
        this.right[node] = right;
        this.item[node] = NO_CHILD;
        this.writeUnionBounds(node);
        return node;
    }

    public refittedInternalArea(itemBounds: Float64Array, leafCount: number): number {
        for (let node = 0; node < leafCount; node++) this.writeLeafBounds(node, itemBounds);
        let internalArea = 0;
        for (let node = leafCount; node < this.count; node++) internalArea += this.writeUnionBounds(node);
        return internalArea;
    }

    public internalArea(leafCount: number): number {
        let internalArea = 0;
        for (let node = leafCount; node < this.count; node++) internalArea += this.area[node];
        return internalArea;
    }

    public isLeaf(node: number): boolean {
        return this.left[node] === NO_CHILD;
    }

    private writeLeafBounds(node: number, itemBounds: Float64Array): void {
        const bounds = this.bounds, from = this.item[node] * AABB_STRIDE, to = node * AABB_STRIDE;
        for (let k = 0; k < AABB_STRIDE; k++) bounds[to + k] = itemBounds[from + k];
        this.area[node] = surfaceArea(bounds, node);
    }

    private writeUnionBounds(node: number): number {
        const bounds = this.bounds, o = node * AABB_STRIDE, l = this.left[node] * AABB_STRIDE, r = this.right[node] * AABB_STRIDE;
        bounds[o + AABB_MIN_X] = Math.min(bounds[l + AABB_MIN_X], bounds[r + AABB_MIN_X]);
        bounds[o + AABB_MIN_Y] = Math.min(bounds[l + AABB_MIN_Y], bounds[r + AABB_MIN_Y]);
        bounds[o + AABB_MIN_Z] = Math.min(bounds[l + AABB_MIN_Z], bounds[r + AABB_MIN_Z]);
        bounds[o + AABB_MAX_X] = Math.max(bounds[l + AABB_MAX_X], bounds[r + AABB_MAX_X]);
        bounds[o + AABB_MAX_Y] = Math.max(bounds[l + AABB_MAX_Y], bounds[r + AABB_MAX_Y]);
        bounds[o + AABB_MAX_Z] = Math.max(bounds[l + AABB_MAX_Z], bounds[r + AABB_MAX_Z]);
        return this.area[node] = surfaceArea(bounds, node);
    }
}
