import {AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z, AABB_STRIDE} from "../../datatypes/aabb";
import {NO_HIT, slabEntry} from "../shapes/rayCasts";
import type {BvhNodes} from "./bvhNodes";
import {NO_ROOT} from "./plocBuilder";

export const NO_ITEM = -1;

export type ItemDistance = (item: number, limit: number) => number;

const INITIAL_STACK_CAPACITY = 64;
const STACK_GROWTH_FACTOR = 2;
const NODE_PUSHES_PER_POP = 2;
const UNSET_ITEM = 0x7fffffff;
const INSERTION_SORT_MAX_COUNT = 16;
const HEAP_CHILDREN = 2;

export class TraversalStack {
    public nodes = new Int32Array(INITIAL_STACK_CAPACITY);
    public entries = new Float64Array(INITIAL_STACK_CAPACITY);

    public grow(): void {
        const nodes = new Int32Array(this.nodes.length * STACK_GROWTH_FACTOR), entries = new Float64Array(this.entries.length * STACK_GROWTH_FACTOR);
        nodes.set(this.nodes);
        entries.set(this.entries);
        this.nodes = nodes;
        this.entries = entries;
    }
}

function nodeEntry(bounds: Float64Array, node: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, expand: number, limit: number): number {
    const o = node * AABB_STRIDE;
    return slabEntry(ox, oy, oz, dx, dy, dz, bounds[o + AABB_MIN_X] - expand, bounds[o + AABB_MIN_Y] - expand, bounds[o + AABB_MIN_Z] - expand,
        bounds[o + AABB_MAX_X] + expand, bounds[o + AABB_MAX_Y] + expand, bounds[o + AABB_MAX_Z] + expand, limit);
}

function pushChildren(stack: TraversalStack, top: number, left: number, leftEntry: number, right: number, rightEntry: number): number {
    const leftHit = leftEntry !== NO_HIT, rightHit = rightEntry !== NO_HIT;
    if (leftHit && rightHit) {
        const leftIsNearer = leftEntry <= rightEntry;
        stack.nodes[top] = leftIsNearer ? right : left;
        stack.entries[top++] = leftIsNearer ? rightEntry : leftEntry;
        stack.nodes[top] = leftIsNearer ? left : right;
        stack.entries[top++] = leftIsNearer ? leftEntry : rightEntry;
    } else if (leftHit) {
        stack.nodes[top] = left;
        stack.entries[top++] = leftEntry;
    } else if (rightHit) {
        stack.nodes[top] = right;
        stack.entries[top++] = rightEntry;
    }
    return top;
}

export function closestItemAlongSegment(nodes: BvhNodes, root: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number,
                                        expand: number, limit: number, distanceTo: ItemDistance, stack: TraversalStack): number {
    if (root === NO_ROOT) return NO_ITEM;
    const bounds = nodes.bounds, left = nodes.left, right = nodes.right, item = nodes.item;
    const rootEntry = nodeEntry(bounds, root, ox, oy, oz, dx, dy, dz, expand, limit);
    if (rootEntry === NO_HIT) return NO_ITEM;
    let best = limit, bestItem = UNSET_ITEM, top = 0;
    stack.nodes[top] = root;
    stack.entries[top++] = rootEntry;
    while (top > 0) {
        const node = stack.nodes[--top];
        if (stack.entries[top] > best) continue;
        if (nodes.isLeaf(node)) {
            const leafItem = item[node], distance = distanceTo(leafItem, best);
            if (distance !== NO_HIT && (distance < best || leafItem < bestItem)) {
                best = distance;
                bestItem = leafItem;
            }
            continue;
        }
        if (top + NODE_PUSHES_PER_POP > stack.nodes.length) stack.grow();
        const l = left[node], r = right[node];
        top = pushChildren(stack, top, l, nodeEntry(bounds, l, ox, oy, oz, dx, dy, dz, expand, best), r, nodeEntry(bounds, r, ox, oy, oz, dx, dy, dz, expand, best));
    }
    return bestItem === UNSET_ITEM ? NO_ITEM : bestItem;
}

export function itemsAlongSegment(nodes: BvhNodes, root: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number,
                                  expand: number, limit: number, distanceTo: ItemDistance, stack: TraversalStack, items: Int32Array, distances: Float64Array): number {
    if (root === NO_ROOT) return 0;
    const bounds = nodes.bounds, left = nodes.left, right = nodes.right, item = nodes.item;
    const rootEntry = nodeEntry(bounds, root, ox, oy, oz, dx, dy, dz, expand, limit);
    if (rootEntry === NO_HIT) return 0;
    let found = 0, top = 0;
    stack.nodes[top] = root;
    stack.entries[top++] = rootEntry;
    while (top > 0) {
        const node = stack.nodes[--top];
        if (nodes.isLeaf(node)) {
            const leafItem = item[node], distance = distanceTo(leafItem, limit);
            if (distance === NO_HIT) continue;
            items[found] = leafItem;
            distances[found++] = distance;
            continue;
        }
        if (top + NODE_PUSHES_PER_POP > stack.nodes.length) stack.grow();
        const l = left[node], r = right[node];
        top = pushChildren(stack, top, l, nodeEntry(bounds, l, ox, oy, oz, dx, dy, dz, expand, limit), r, nodeEntry(bounds, r, ox, oy, oz, dx, dy, dz, expand, limit));
    }
    sortByDistanceThenItem(items, distances, found);
    return found;
}

function precedes(items: Int32Array, distances: Float64Array, a: number, b: number): boolean {
    return distances[a] < distances[b] || (distances[a] === distances[b] && items[a] < items[b]);
}

function swap(items: Int32Array, distances: Float64Array, a: number, b: number): void {
    const item = items[a], distance = distances[a];
    items[a] = items[b];
    distances[a] = distances[b];
    items[b] = item;
    distances[b] = distance;
}

function insertionSort(items: Int32Array, distances: Float64Array, count: number): void {
    for (let i = 1; i < count; i++) {
        const item = items[i], distance = distances[i];
        let j = i - 1;
        while (j >= 0 && (distances[j] > distance || (distances[j] === distance && items[j] > item))) {
            items[j + 1] = items[j];
            distances[j + 1] = distances[j];
            j--;
        }
        items[j + 1] = item;
        distances[j + 1] = distance;
    }
}

function siftDown(items: Int32Array, distances: Float64Array, start: number, end: number): void {
    let parent = start;
    for (;;) {
        let child = parent * HEAP_CHILDREN + 1;
        if (child >= end) return;
        if (child + 1 < end && precedes(items, distances, child, child + 1)) child++;
        if (!precedes(items, distances, parent, child)) return;
        swap(items, distances, parent, child);
        parent = child;
    }
}

function heapSort(items: Int32Array, distances: Float64Array, count: number): void {
    for (let start = (count >> 1) - 1; start >= 0; start--) siftDown(items, distances, start, count);
    for (let end = count - 1; end > 0; end--) {
        swap(items, distances, 0, end);
        siftDown(items, distances, 0, end);
    }
}

export function sortByDistanceThenItem(items: Int32Array, distances: Float64Array, count: number): void {
    if (count <= INSERTION_SORT_MAX_COUNT) insertionSort(items, distances, count);
    else heapSort(items, distances, count);
}
