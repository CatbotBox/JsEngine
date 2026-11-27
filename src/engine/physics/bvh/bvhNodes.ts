import {AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z, AABB_STRIDE} from "../../datatypes/aabb";

export const NO_CHILD = -1;
export const NO_PARENT = -1;
const SURFACE_AREA_FACTOR = 2;
const EMPTY_AREA = 0;
const INITIAL_CAPACITY = 1024;
const GROWTH_FACTOR = 2;
const QUARTER = 0.25;

function surfaceArea(x: number, y: number, z: number): number {
    if (x < 0 || y < 0 || z < 0) return EMPTY_AREA;
    return SURFACE_AREA_FACTOR * (x * y + y * z + z * x);
}

function grownInts(from: Int32Array, capacity: number): Int32Array {
    const to = new Int32Array(capacity);
    to.set(from);
    return to;
}

function grownFloats(from: Float64Array, capacity: number): Float64Array {
    const to = new Float64Array(capacity);
    to.set(from);
    return to;
}

export class BvhNodes {
    public count = 0;
    public bounds: Float64Array = new Float64Array(INITIAL_CAPACITY * AABB_STRIDE);
    public left: Int32Array = new Int32Array(INITIAL_CAPACITY);
    public right: Int32Array = new Int32Array(INITIAL_CAPACITY);
    public parent: Int32Array = new Int32Array(INITIAL_CAPACITY);
    public item: Int32Array = new Int32Array(INITIAL_CAPACITY);
    public area: Float64Array = new Float64Array(INITIAL_CAPACITY);
    public builtArea: Float64Array = new Float64Array(INITIAL_CAPACITY);
    private freeNodes: Int32Array = new Int32Array(INITIAL_CAPACITY);
    private freeCount = 0;

    public get liveCount(): number {
        return this.count - this.freeCount;
    }

    public reset(capacity: number): void {
        this.count = 0;
        this.freeCount = 0;
        if (capacity <= this.left.length) return;
        this.bounds = new Float64Array(capacity * AABB_STRIDE);
        this.left = new Int32Array(capacity);
        this.right = new Int32Array(capacity);
        this.parent = new Int32Array(capacity);
        this.item = new Int32Array(capacity);
        this.area = new Float64Array(capacity);
        this.builtArea = new Float64Array(capacity);
        this.freeNodes = new Int32Array(capacity);
    }

    public addLeaf(item: number, itemBounds: Float64Array): number {
        const node = this.allocated();
        this.left[node] = NO_CHILD;
        this.right[node] = NO_CHILD;
        this.parent[node] = NO_PARENT;
        this.item[node] = item;
        this.writeLeafBounds(node, itemBounds);
        return node;
    }

    public addParent(left: number, right: number): number {
        const node = this.allocated();
        this.left[node] = left;
        this.right[node] = right;
        this.parent[node] = NO_PARENT;
        this.parent[left] = node;
        this.parent[right] = node;
        this.item[node] = NO_CHILD;
        this.builtArea[node] = this.writeUnionBounds(node);
        return node;
    }

    public free(node: number): void {
        this.freeNodes[this.freeCount++] = node;
    }

    public replaceChild(node: number, child: number, replacement: number): void {
        if (this.left[node] === child) this.left[node] = replacement;
        else this.right[node] = replacement;
        this.parent[replacement] = node;
    }

    public refitUpFrom(node: number): void {
        for (let ancestor = node; ancestor !== NO_PARENT; ancestor = this.parent[ancestor]) this.writeUnionBounds(ancestor);
    }

    public refittedInternalArea(itemBounds: Float64Array, order: Int32Array, leafCount: number, nodeCount: number): number {
        for (let k = 0; k < leafCount; k++) this.writeLeafBounds(order[k], itemBounds);
        let internalArea = 0;
        for (let k = leafCount; k < nodeCount; k++) internalArea += this.writeUnionBounds(order[k]);
        return internalArea;
    }

    public refittedInternalAreaInCreationOrder(itemBounds: Float64Array, leafCount: number, nodeCount: number): number {
        for (let node = 0; node < leafCount; node++) this.writeLeafBounds(node, itemBounds);
        let internalArea = 0;
        for (let node = leafCount; node < nodeCount; node++) internalArea += this.writeUnionBounds(node);
        return internalArea;
    }

    public isLeaf(node: number): boolean {
        return this.left[node] === NO_CHILD;
    }

    public unionArea(a: number, b: number): number {
        const bounds = this.bounds, p = a * AABB_STRIDE, q = b * AABB_STRIDE;
        return surfaceArea(
            Math.max(bounds[p + AABB_MAX_X], bounds[q + AABB_MAX_X]) - Math.min(bounds[p + AABB_MIN_X], bounds[q + AABB_MIN_X]),
            Math.max(bounds[p + AABB_MAX_Y], bounds[q + AABB_MAX_Y]) - Math.min(bounds[p + AABB_MIN_Y], bounds[q + AABB_MIN_Y]),
            Math.max(bounds[p + AABB_MAX_Z], bounds[q + AABB_MAX_Z]) - Math.min(bounds[p + AABB_MIN_Z], bounds[q + AABB_MIN_Z]));
    }

    public centreDistanceSquared(a: number, b: number): number {
        const bounds = this.bounds, p = a * AABB_STRIDE, q = b * AABB_STRIDE;
        const x = bounds[p + AABB_MIN_X] + bounds[p + AABB_MAX_X] - bounds[q + AABB_MIN_X] - bounds[q + AABB_MAX_X];
        const y = bounds[p + AABB_MIN_Y] + bounds[p + AABB_MAX_Y] - bounds[q + AABB_MIN_Y] - bounds[q + AABB_MAX_Y];
        const z = bounds[p + AABB_MIN_Z] + bounds[p + AABB_MAX_Z] - bounds[q + AABB_MIN_Z] - bounds[q + AABB_MAX_Z];
        return (x * x + y * y + z * z) * QUARTER;
    }

    private allocated(): number {
        if (this.freeCount > 0) return this.freeNodes[--this.freeCount];
        if (this.count === this.left.length) this.grow(this.left.length * GROWTH_FACTOR);
        return this.count++;
    }

    private grow(capacity: number): void {
        this.bounds = grownFloats(this.bounds, capacity * AABB_STRIDE);
        this.left = grownInts(this.left, capacity);
        this.right = grownInts(this.right, capacity);
        this.parent = grownInts(this.parent, capacity);
        this.item = grownInts(this.item, capacity);
        this.area = grownFloats(this.area, capacity);
        this.builtArea = grownFloats(this.builtArea, capacity);
        this.freeNodes = grownInts(this.freeNodes, capacity);
    }

    private writeLeafBounds(node: number, itemBounds: Float64Array): void {
        const bounds = this.bounds, from = this.item[node] * AABB_STRIDE, to = node * AABB_STRIDE;
        for (let k = 0; k < AABB_STRIDE; k++) bounds[to + k] = itemBounds[from + k];
        this.area[node] = surfaceArea(bounds[to + AABB_MAX_X] - bounds[to + AABB_MIN_X], bounds[to + AABB_MAX_Y] - bounds[to + AABB_MIN_Y], bounds[to + AABB_MAX_Z] - bounds[to + AABB_MIN_Z]);
    }

    private writeUnionBounds(node: number): number {
        const bounds = this.bounds, o = node * AABB_STRIDE, l = this.left[node] * AABB_STRIDE, r = this.right[node] * AABB_STRIDE;
        const minX = bounds[o + AABB_MIN_X] = Math.min(bounds[l + AABB_MIN_X], bounds[r + AABB_MIN_X]);
        const minY = bounds[o + AABB_MIN_Y] = Math.min(bounds[l + AABB_MIN_Y], bounds[r + AABB_MIN_Y]);
        const minZ = bounds[o + AABB_MIN_Z] = Math.min(bounds[l + AABB_MIN_Z], bounds[r + AABB_MIN_Z]);
        const maxX = bounds[o + AABB_MAX_X] = Math.max(bounds[l + AABB_MAX_X], bounds[r + AABB_MAX_X]);
        const maxY = bounds[o + AABB_MAX_Y] = Math.max(bounds[l + AABB_MAX_Y], bounds[r + AABB_MAX_Y]);
        const maxZ = bounds[o + AABB_MAX_Z] = Math.max(bounds[l + AABB_MAX_Z], bounds[r + AABB_MAX_Z]);
        return this.area[node] = surfaceArea(maxX - minX, maxY - minY, maxZ - minZ);
    }
}
