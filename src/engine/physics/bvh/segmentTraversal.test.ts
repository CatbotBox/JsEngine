import {describe, expect, test} from "../../testing/harness";
import {AABB_STRIDE} from "../../datatypes/aabb";
import {Mulberry32Random} from "../../math/randomSource";
import {writeAabb} from "../shapes/aabb";
import {NO_HIT, sphereCastAabbDistance} from "../shapes/rayCasts";
import {BvhNodes} from "./bvhNodes";
import {ClusteredBvh} from "./clusteredBvh";
import {sortByDistanceThenItem} from "./distanceSort";
import {NO_ROOT} from "./plocBuilder";
import {closestItemAlongSegment, itemsAlongSegment, NO_ITEM, TraversalStack} from "./segmentTraversal";
import type {ItemDistance} from "./segmentTraversal";

const ITEMS = 600, SEED = 77, FIELD_UNITS = 40, MIN_HALF_UNITS = 0.2, MAX_HALF_UNITS = 2.5, CASTS = 300, MAX_RADIUS_UNITS = 1.5, RAY_SHARE = 0.4;
const SKIPPED_EVERY = 7;
const ROW = 200, ROW_SPACING_UNITS = 3, MAX_CLOSEST_VISITS = 12;
const CHAIN = 300, CHAIN_SPACING_UNITS = 2;
const RAY = 0;
const HALF_UNIT = 0.5;
const SORT_SEED = 5, SORT_SIZES = [0, 1, 2, 16, 17, 64, 333], DISTINCT_DISTANCES = 9;

interface Segment {
    readonly ox: number;
    readonly oy: number;
    readonly oz: number;
    readonly dx: number;
    readonly dy: number;
    readonly dz: number;
    readonly radius: number;
    readonly limit: number;
}

function segmentOf(ox: number, oy: number, oz: number, x: number, y: number, z: number, radius: number, limit: number): Segment {
    const length = Math.hypot(x, y, z);
    return {ox, oy, oz, dx: x / length, dy: y / length, dz: z / length, radius, limit};
}

function itemDistance(bounds: Float64Array, segment: Segment, skipped: (item: number) => boolean, visits: number[] = []): ItemDistance {
    const {ox, oy, oz, dx, dy, dz, radius} = segment;
    return (item, limit) => {
        visits.push(item);
        return skipped(item) ? NO_HIT : sphereCastAabbDistance(ox, oy, oz, dx, dy, dz, radius, limit, bounds, item * AABB_STRIDE);
    };
}

function closestOf(bvh: ClusteredBvh, segment: Segment, distanceTo: ItemDistance, stack: TraversalStack = new TraversalStack()): number {
    const {ox, oy, oz, dx, dy, dz, radius, limit} = segment;
    return closestItemAlongSegment(bvh.nodes, bvh.rootNode, ox, oy, oz, dx, dy, dz, radius, limit, distanceTo, stack);
}

function allOf(nodes: BvhNodes, root: number, segment: Segment, distanceTo: ItemDistance, capacity: number): [number, number][] {
    const {ox, oy, oz, dx, dy, dz, radius, limit} = segment, items = new Int32Array(capacity), distances = new Float64Array(capacity);
    const count = itemsAlongSegment(nodes, root, ox, oy, oz, dx, dy, dz, radius, limit, distanceTo, new TraversalStack(), items, distances);
    return Array.from({length: count}, (_, k): [number, number] => [items[k], distances[k]]);
}

function bruteForce(count: number, segment: Segment, distanceTo: ItemDistance): [number, number][] {
    const hits: [number, number][] = [];
    for (let item = 0; item < count; item++) {
        const distance = distanceTo(item, segment.limit);
        if (distance !== NO_HIT) hits.push([item, distance]);
    }
    return hits.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}

function builtBvh(bounds: Float64Array, count: number): ClusteredBvh {
    const bvh = new ClusteredBvh(), items = Int32Array.from({length: count}, (_, k) => k);
    bvh.rebuild(bounds, items, count);
    return bvh;
}

function randomBounds(random: Mulberry32Random, count: number): Float64Array {
    const bounds = new Float64Array(count * AABB_STRIDE), half = () => MIN_HALF_UNITS + random.next() * MAX_HALF_UNITS;
    for (let item = 0; item < count; item++) {
        const x = (random.next() - 0.5) * FIELD_UNITS, y = (random.next() - 0.5) * FIELD_UNITS, z = (random.next() - 0.5) * FIELD_UNITS;
        const hx = half(), hy = half(), hz = half();
        writeAabb(bounds, item * AABB_STRIDE, x - hx, y - hy, z - hz, x + hx, y + hy, z + hz);
    }
    return bounds;
}

function randomSegment(random: Mulberry32Random): Segment {
    const spread = FIELD_UNITS, radius = random.next() < RAY_SHARE ? RAY : random.next() * MAX_RADIUS_UNITS;
    const limit = random.next() < HALF_UNIT ? Infinity : random.next() * FIELD_UNITS * 2;
    return segmentOf((random.next() - 0.5) * spread, (random.next() - 0.5) * spread, (random.next() - 0.5) * spread,
        random.next() - 0.5, random.next() - 0.5, random.next() - 0.5, radius, limit);
}

describe("segment traversal", () => {
    test("closest and all hits agree with brute force over every item, with some items skipped", () => {
        const random = new Mulberry32Random(SEED), bounds = randomBounds(random, ITEMS), bvh = builtBvh(bounds, ITEMS);
        const skipped = (item: number) => item % SKIPPED_EVERY === 0;
        let withHits = 0;
        for (let cast = 0; cast < CASTS; cast++) {
            const segment = randomSegment(random), distanceTo = itemDistance(bounds, segment, skipped), expected = bruteForce(ITEMS, segment, distanceTo);
            expect(closestOf(bvh, segment, distanceTo)).toBe(expected.length === 0 ? NO_ITEM : expected[0][0]);
            expect(allOf(bvh.nodes, bvh.rootNode, segment, distanceTo, ITEMS)).toEqual(expected);
            if (expected.length > 1) withHits++;
        }
        expect(withHits).toBeGreaterThan(CASTS / 4);
    });

    test("ties go to the lower item, both for the closest hit and in the all-hits order", () => {
        const count = 40, bounds = new Float64Array(count * AABB_STRIDE);
        for (let item = 0; item < count; item++) writeAabb(bounds, item * AABB_STRIDE, 5 + (item % 2) * 10, -1, -1, 6 + (item % 2) * 10, 1, 1);
        const bvh = builtBvh(bounds, count), segment = segmentOf(0, 0, 0, 1, 0, 0, RAY, Infinity), distanceTo = itemDistance(bounds, segment, () => false);
        expect(closestOf(bvh, segment, distanceTo)).toBe(0);
        const hits = allOf(bvh.nodes, bvh.rootNode, segment, distanceTo, count);
        expect(hits.map(([item]) => item)).toEqual([...Array.from({length: count / 2}, (_, k) => k * 2), ...Array.from({length: count / 2}, (_, k) => k * 2 + 1)]);
        const firstSkipped = (item: number) => item === 0;
        expect(closestOf(bvh, segment, itemDistance(bounds, segment, firstSkipped))).toBe(2);
    });

    test("the closest hit visits the nearer child first and skips nodes beyond the best hit so far", () => {
        const bounds = new Float64Array(ROW * AABB_STRIDE);
        for (let item = 0; item < ROW; item++) {
            const x = item * ROW_SPACING_UNITS;
            writeAabb(bounds, item * AABB_STRIDE, x - HALF_UNIT, -HALF_UNIT, -HALF_UNIT, x + HALF_UNIT, HALF_UNIT, HALF_UNIT);
        }
        const bvh = builtBvh(bounds, ROW), visits: number[] = [];
        const fromLeft = segmentOf(-10, 0, 0, 1, 0, 0, RAY, Infinity), fromRight = segmentOf(ROW * ROW_SPACING_UNITS + 10, 0, 0, -1, 0, 0, 0.25, Infinity);
        expect(closestOf(bvh, fromLeft, itemDistance(bounds, fromLeft, () => false, visits))).toBe(0);
        expect(visits.length).toBeLessThan(MAX_CLOSEST_VISITS);
        visits.length = 0;
        expect(closestOf(bvh, fromRight, itemDistance(bounds, fromRight, () => false, visits))).toBe(ROW - 1);
        expect(visits.length).toBeLessThan(MAX_CLOSEST_VISITS);
    });

    test("a tree deeper than the stack's first capacity grows the stack and still finds every hit", () => {
        const nodes = new BvhNodes(), bounds = new Float64Array(CHAIN * AABB_STRIDE);
        for (let item = 0; item < CHAIN; item++) {
            const x = (CHAIN - item) * CHAIN_SPACING_UNITS;
            writeAabb(bounds, item * AABB_STRIDE, x - HALF_UNIT, -HALF_UNIT, -HALF_UNIT, x + HALF_UNIT, HALF_UNIT, HALF_UNIT);
        }
        let root = nodes.addLeaf(CHAIN - 1, bounds);
        for (let item = CHAIN - 2; item >= 0; item--) root = nodes.addParent(nodes.addLeaf(item, bounds), root);
        const segment = segmentOf(0, 0, 0, 1, 0, 0, RAY, Infinity), distanceTo = itemDistance(bounds, segment, () => false), stack = new TraversalStack();
        const firstCapacity = stack.nodes.length;
        expect(allOf(nodes, root, segment, distanceTo, CHAIN)).toEqual(bruteForce(CHAIN, segment, distanceTo));
        expect(closestItemAlongSegment(nodes, root, 0, 0, 0, 1, 0, 0, RAY, Infinity, distanceTo, stack)).toBe(CHAIN - 1);
        const far = segmentOf(CHAIN * CHAIN_SPACING_UNITS + 10, 0, 0, -1, 0, 0, RAY, Infinity);
        expect(closestItemAlongSegment(nodes, root, far.ox, 0, 0, -1, 0, 0, RAY, Infinity, itemDistance(bounds, far, () => false), stack)).toBe(0);
        expect(allOf(nodes, root, far, itemDistance(bounds, far, () => false), CHAIN).length).toBe(CHAIN);
        expect(stack.nodes.length).toBeGreaterThan(firstCapacity);
    });

    test("an empty tree or a segment that misses the root finds nothing", () => {
        const bounds = new Float64Array(AABB_STRIDE), nodes = new BvhNodes();
        writeAabb(bounds, 0, -1, -1, -1, 1, 1, 1);
        const away = segmentOf(5, 0, 0, 1, 0, 0, RAY, Infinity), distanceTo = itemDistance(bounds, away, () => false);
        expect(closestItemAlongSegment(nodes, NO_ROOT, 0, 0, 0, 1, 0, 0, RAY, Infinity, distanceTo, new TraversalStack())).toBe(NO_ITEM);
        expect(allOf(nodes, NO_ROOT, away, distanceTo, 1)).toEqual([]);
        const root = nodes.addLeaf(0, bounds);
        expect(closestItemAlongSegment(nodes, root, 5, 0, 0, 1, 0, 0, RAY, Infinity, distanceTo, new TraversalStack())).toBe(NO_ITEM);
        expect(closestItemAlongSegment(nodes, root, -5, 0, 0, 1, 0, 0, RAY, 3.9, distanceTo, new TraversalStack())).toBe(NO_ITEM);
    });
});

describe("sortByDistanceThenItem", () => {
    test("orders by distance, then by item, on both the small and the large path", () => {
        const random = new Mulberry32Random(SORT_SEED);
        for (const size of SORT_SIZES) {
            const items = new Int32Array(size + 1), distances = new Float64Array(size + 1), pairs: [number, number][] = [];
            for (let k = 0; k < size; k++) {
                const item = Math.floor(random.next() * size * 4), distance = Math.floor(random.next() * DISTINCT_DISTANCES) / 2;
                items[k] = item;
                distances[k] = distance;
                pairs.push([item, distance]);
            }
            items[size] = -1;
            sortByDistanceThenItem(items, distances, size);
            pairs.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
            expect(Array.from({length: size}, (_, k) => [items[k], distances[k]])).toEqual(pairs);
            expect(items[size]).toBe(-1);
        }
    });
});
