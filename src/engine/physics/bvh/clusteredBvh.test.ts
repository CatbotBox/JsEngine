import {describe, expect, test} from "../../testing/harness";
import {AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z, AABB_STRIDE} from "../../datatypes/aabb";
import {Mulberry32Random} from "../../math/randomSource";
import {aabbOverlapsAabb, writeAabb, writeEmptyAabb} from "../shapes/aabb";
import {NO_PARENT} from "./bvhNodes";
import {CHURN_REBUILD_SHARE, ClusteredBvh, NO_LEAF, PLOC_WINDOW_RADIUS, REBUILD_AREA_FACTOR, SPAWN_REBUILD_SHARE} from "./clusteredBvh";
import {PairList} from "./pairList";
import {NO_ROOT} from "./plocBuilder";

const ITEMS = 400, TICKS = 80, QUERIES_PER_TICK = 20;
const WORLD_UNITS = 60, MAX_HALF_UNITS = 2, MAX_STEP_UNITS = 0.6, QUERY_HALF_UNITS = 4;
const SEED = 1127;
const NEVER_LOOSE = Infinity;
const SPREAD_FACTOR = 10;
const EVERY_OTHER = 2;
const CHURN_CAPACITY = 700, CHURN_START = 300, CHURN_TICKS = 150, CHURN_SEED = 2811;
const MAX_DESPAWNS_PER_TICK = 10, MAX_SPAWNS_PER_TICK = 12, BURST_EVERY = 50, BURST_SPAWNS = 200;
const TELEPORT_CHANCE = 0.01;
const SPAWN_SHARE = 0.25;
const NOT_REACHED = -1;
const AXES = 3;

class MovingBoxes {
    public readonly bounds = new Float64Array(ITEMS * AABB_STRIDE);
    public readonly items = Int32Array.from({length: ITEMS}, (_, i) => i);
    private readonly random = new Mulberry32Random(SEED);

    public constructor() {
        for (let i = 0; i < ITEMS; i++) {
            const x = this.between(0, WORLD_UNITS), y = this.between(0, WORLD_UNITS), z = this.between(0, WORLD_UNITS), h = this.between(0, MAX_HALF_UNITS);
            writeAabb(this.bounds, i * AABB_STRIDE, x - h, y - h, z - h, x + h, y + h, z + h);
        }
    }

    public between(min: number, max: number): number {
        return min + this.random.next() * (max - min);
    }

    public step(): void {
        for (let i = 0; i < ITEMS * AABB_STRIDE; i += AABB_STRIDE) {
            for (let axis = AABB_MIN_X; axis < AABB_MAX_X; axis++) {
                const move = this.between(-MAX_STEP_UNITS, MAX_STEP_UNITS);
                this.bounds[i + axis] += move;
                this.bounds[i + axis + AABB_MAX_X] += move;
            }
        }
    }
}

function bruteForcePairs(bounds: Float64Array): string[] {
    const keys: string[] = [];
    for (let a = 0; a < ITEMS; a++) {
        for (let b = a + 1; b < ITEMS; b++) if (aabbOverlapsAabb(bounds, a * AABB_STRIDE, bounds, b * AABB_STRIDE)) keys.push(`${a}-${b}`);
    }
    return keys.sort();
}

function treePairs(bvh: ClusteredBvh, out: PairList): string[] {
    bvh.candidatePairsInto(out);
    return Array.from({length: out.pairCount}, (_, k) => `${out.pairA[k]}-${out.pairB[k]}`).sort();
}

function bruteForceQuery(bounds: Float64Array, query: Float64Array): number[] {
    return Array.from({length: ITEMS}, (_, i) => i).filter(i => aabbOverlapsAabb(bounds, i * AABB_STRIDE, query, 0));
}

class ChurningBoxes {
    public readonly bounds = new Float64Array(CHURN_CAPACITY * AABB_STRIDE);
    public readonly live: number[] = [];
    public readonly removed: number[] = [];
    public readonly added: number[] = [];
    private readonly free: number[] = [];
    private readonly random: Mulberry32Random;
    private nextItem = 0;

    public constructor(seed: number) {
        this.random = new Mulberry32Random(seed);
        for (let i = 0; i < CHURN_START; i++) this.spawn();
        this.added.length = 0;
    }

    public between(min: number, max: number): number {
        return min + this.random.next() * (max - min);
    }

    public step(tick: number): void {
        this.removed.length = 0;
        this.added.length = 0;
        const despawns = Math.floor(this.between(0, MAX_DESPAWNS_PER_TICK + 1));
        for (let k = 0; k < despawns && this.live.length > 0; k++) this.despawn(Math.floor(this.between(0, this.live.length)));
        const spawns = tick % BURST_EVERY === BURST_EVERY - 1 ? BURST_SPAWNS : Math.floor(this.between(0, MAX_SPAWNS_PER_TICK + 1));
        for (let k = 0; k < spawns && this.live.length < CHURN_CAPACITY; k++) this.spawn();
        for (const item of this.live) this.move(item);
        this.removed.sort((a, b) => a - b);
        this.added.sort((a, b) => a - b);
    }

    private spawn(): void {
        const item = this.free.length > 0 ? this.free.pop()! : this.nextItem++;
        const x = this.between(0, WORLD_UNITS), y = this.between(0, WORLD_UNITS), z = this.between(0, WORLD_UNITS), h = this.between(0, MAX_HALF_UNITS);
        writeAabb(this.bounds, item * AABB_STRIDE, x - h, y - h, z - h, x + h, y + h, z + h);
        this.live.push(item);
        this.added.push(item);
    }

    private despawn(index: number): void {
        const item = this.live[index];
        this.live.splice(index, 1);
        this.free.push(item);
        this.removed.push(item);
        writeEmptyAabb(this.bounds, item * AABB_STRIDE);
    }

    private move(item: number): void {
        const o = item * AABB_STRIDE, teleports = this.random.next() < TELEPORT_CHANCE;
        for (let axis = AABB_MIN_X; axis < AXES; axis++) {
            const move = teleports ? this.between(-WORLD_UNITS, WORLD_UNITS) : this.between(-MAX_STEP_UNITS, MAX_STEP_UNITS);
            this.bounds[o + axis] += move;
            this.bounds[o + axis + AABB_MAX_X] += move;
        }
    }
}

function rebuildOver(bvh: ClusteredBvh, boxes: ChurningBoxes): void {
    bvh.rebuild(boxes.bounds, Int32Array.from(boxes.live), boxes.live.length);
}

function applyChanges(bvh: ClusteredBvh, boxes: ChurningBoxes): boolean {
    for (const item of boxes.removed) bvh.remove(item);
    if (bvh.insertsCallForRebuild(boxes.added.length, boxes.live.length)) {
        rebuildOver(bvh, boxes);
        return true;
    }
    for (const item of boxes.added) bvh.insert(item, boxes.bounds);
    if (bvh.refitStillTight(boxes.bounds)) return false;
    rebuildOver(bvh, boxes);
    return true;
}

function boxContains(bounds: Float64Array, outer: number, inner: number): boolean {
    const o = outer * AABB_STRIDE, i = inner * AABB_STRIDE;
    return bounds[o + AABB_MIN_X] <= bounds[i + AABB_MIN_X] && bounds[o + AABB_MIN_Y] <= bounds[i + AABB_MIN_Y] && bounds[o + AABB_MIN_Z] <= bounds[i + AABB_MIN_Z]
        && bounds[o + AABB_MAX_X] >= bounds[i + AABB_MAX_X] && bounds[o + AABB_MAX_Y] >= bounds[i + AABB_MAX_Y] && bounds[o + AABB_MAX_Z] >= bounds[i + AABB_MAX_Z];
}

function reachableNodes(bvh: ClusteredBvh, problems: string[]): number[] {
    const nodes = bvh.nodes, reached: number[] = [];
    if (bvh.rootNode === NO_ROOT) return reached;
    if (nodes.parent[bvh.rootNode] !== NO_PARENT) problems.push(`root ${bvh.rootNode} has parent ${nodes.parent[bvh.rootNode]}`);
    const stack = [bvh.rootNode];
    while (stack.length > 0) {
        const node = stack.pop()!;
        reached.push(node);
        if (nodes.isLeaf(node)) continue;
        for (const child of [nodes.left[node], nodes.right[node]]) {
            if (nodes.parent[child] !== node) problems.push(`node ${child} has parent ${nodes.parent[child]}, its parent is ${node}`);
            if (!boxContains(nodes.bounds, node, child)) problems.push(`node ${node} does not bound its child ${child}`);
            stack.push(child);
        }
    }
    return reached;
}

function leafProblems(bvh: ClusteredBvh, boxes: ChurningBoxes, reached: readonly number[], problems: string[]): void {
    const nodes = bvh.nodes, leavesOfItem = new Map<number, number>(), live = new Set(boxes.live);
    for (const node of reached) {
        if (!nodes.isLeaf(node)) continue;
        const item = nodes.item[node];
        leavesOfItem.set(item, (leavesOfItem.get(item) ?? 0) + 1);
        if (bvh.leafOf(item) !== node) problems.push(`item ${item} maps to leaf ${bvh.leafOf(item)}, its leaf is ${node}`);
        const leafBox = Array.from(nodes.bounds.subarray(node * AABB_STRIDE, (node + 1) * AABB_STRIDE));
        const itemBox = Array.from(boxes.bounds.subarray(item * AABB_STRIDE, (item + 1) * AABB_STRIDE));
        if (leafBox.join() !== itemBox.join()) problems.push(`leaf ${node} box ${leafBox} is not item ${item}'s ${itemBox}`);
    }
    for (const item of boxes.live) if (leavesOfItem.get(item) !== 1) problems.push(`live item ${item} has ${leavesOfItem.get(item) ?? 0} leaves`);
    for (const item of leavesOfItem.keys()) if (!live.has(item)) problems.push(`released item ${item} has a leaf`);
    for (let item = 0; item < CHURN_CAPACITY; item++) {
        if ((bvh.leafOf(item) !== NO_LEAF) !== live.has(item)) problems.push(`item ${item} live ${live.has(item)} but maps to leaf ${bvh.leafOf(item)}`);
    }
    if (bvh.leaves !== boxes.live.length) problems.push(`${bvh.leaves} leaves for ${boxes.live.length} live items`);
}

function orderProblems(bvh: ClusteredBvh, reached: readonly number[], problems: string[]): void {
    const nodes = bvh.nodes, order = bvh.order, listed = Array.from(order.nodes.subarray(0, order.nodeCount));
    const position = new Map(listed.map((node, k) => [node, k]));
    if (position.size !== listed.length) problems.push("the refit order lists a node twice");
    if ([...listed].sort((a, b) => a - b).join() !== [...reached].sort((a, b) => a - b).join()) problems.push("the refit order is not the live nodes");
    if (listed.slice(0, order.leafCount).some(node => !nodes.isLeaf(node)) || order.leafCount !== bvh.leaves) problems.push("the refit order's leaf section is wrong");
    for (const node of listed) {
        if (nodes.isLeaf(node)) continue;
        const at = position.get(node)!;
        if ((position.get(nodes.left[node]) ?? NOT_REACHED) >= at || (position.get(nodes.right[node]) ?? NOT_REACHED) >= at) problems.push(`node ${node} is refitted before a child`);
    }
    if (nodes.liveCount !== reached.length) problems.push(`${nodes.liveCount} nodes in use, ${reached.length} in the tree`);
}

function treeProblems(bvh: ClusteredBvh, boxes: ChurningBoxes): string[] {
    const problems: string[] = [];
    const reached = reachableNodes(bvh, problems);
    leafProblems(bvh, boxes, reached, problems);
    orderProblems(bvh, reached, problems);
    return problems;
}

function livePairs(bvh: ClusteredBvh, out: PairList): string[] {
    bvh.candidatePairsInto(out);
    return Array.from({length: out.pairCount}, (_, k) => `${out.pairA[k]}-${out.pairB[k]}`).sort();
}

function bruteForceLivePairs(boxes: ChurningBoxes): string[] {
    const keys: string[] = [], live = [...boxes.live].sort((a, b) => a - b), bounds = boxes.bounds;
    for (let i = 0; i < live.length; i++) {
        for (let j = i + 1; j < live.length; j++) if (aabbOverlapsAabb(bounds, live[i] * AABB_STRIDE, bounds, live[j] * AABB_STRIDE)) keys.push(`${live[i]}-${live[j]}`);
    }
    return keys.sort();
}

describe("ClusteredBvh", () => {
    test("a refit-only tree matches brute force over many moving ticks", () => {
        const boxes = new MovingBoxes(), bvh = new ClusteredBvh(PLOC_WINDOW_RADIUS, NEVER_LOOSE), pairs = new PairList();
        const query = new Float64Array(AABB_STRIDE);
        bvh.rebuild(boxes.bounds, boxes.items, ITEMS);
        for (let tick = 0; tick < TICKS; tick++) {
            boxes.step();
            expect(bvh.refitStillTight(boxes.bounds)).toBe(true);
            expect(treePairs(bvh, pairs)).toEqual(bruteForcePairs(boxes.bounds));
            for (let q = 0; q < QUERIES_PER_TICK; q++) {
                const x = boxes.between(0, WORLD_UNITS), y = boxes.between(0, WORLD_UNITS), z = boxes.between(0, WORLD_UNITS);
                writeAabb(query, 0, x - QUERY_HALF_UNITS, y - QUERY_HALF_UNITS, z - QUERY_HALF_UNITS, x + QUERY_HALF_UNITS, y + QUERY_HALF_UNITS, z + QUERY_HALF_UNITS);
                const found = bvh.candidatesInAabb(query[AABB_MIN_X], query[AABB_MIN_Y], query[AABB_MIN_Z], query[AABB_MAX_X], query[AABB_MAX_Y], query[AABB_MAX_Z]);
                expect(Array.from(bvh.candidates.subarray(0, found)).sort((a, b) => a - b)).toEqual(bruteForceQuery(boxes.bounds, query));
            }
        }
    });

    test("reports the tree loose once its boxes spread past the rebuild factor", () => {
        const boxes = new MovingBoxes(), bvh = new ClusteredBvh();
        bvh.rebuild(boxes.bounds, boxes.items, ITEMS);
        expect(bvh.refitStillTight(boxes.bounds)).toBe(true);
        for (let i = 0; i < boxes.bounds.length; i++) boxes.bounds[i] *= SPREAD_FACTOR;
        expect(bvh.refitStillTight(boxes.bounds)).toBe(false);
    });

    test("a rebuild over listed items leaves the others out of every result", () => {
        const boxes = new MovingBoxes(), bvh = new ClusteredBvh();
        const listed = Int32Array.from(boxes.items.filter(i => i % EVERY_OTHER === 0));
        bvh.rebuild(boxes.bounds, listed, listed.length);
        expect(bvh.leaves).toBe(listed.length);
        const found = bvh.candidatesInAabb(-Infinity, -Infinity, -Infinity, Infinity, Infinity, Infinity);
        expect(Array.from(bvh.candidates.subarray(0, found)).sort((a, b) => a - b)).toEqual(Array.from(listed));
    });

    test("inserts and removals over many ticks keep one leaf per live item and match brute force", () => {
        const boxes = new ChurningBoxes(CHURN_SEED), bvh = new ClusteredBvh(), pairs = new PairList(), query = new Float64Array(AABB_STRIDE);
        let insertTicks = 0, rebuildTicks = 0;
        for (let tick = 0; tick < CHURN_TICKS; tick++) {
            boxes.step(tick);
            if (applyChanges(bvh, boxes)) rebuildTicks++;
            else if (boxes.added.length > 0) insertTicks++;
            expect(treeProblems(bvh, boxes)).toEqual([]);
            expect(livePairs(bvh, pairs)).toEqual(bruteForceLivePairs(boxes));
            for (let q = 0; q < QUERIES_PER_TICK; q++) {
                const x = boxes.between(0, WORLD_UNITS), y = boxes.between(0, WORLD_UNITS), z = boxes.between(0, WORLD_UNITS);
                writeAabb(query, 0, x - QUERY_HALF_UNITS, y - QUERY_HALF_UNITS, z - QUERY_HALF_UNITS, x + QUERY_HALF_UNITS, y + QUERY_HALF_UNITS, z + QUERY_HALF_UNITS);
                const found = bvh.candidatesInAabb(query[AABB_MIN_X], query[AABB_MIN_Y], query[AABB_MIN_Z], query[AABB_MAX_X], query[AABB_MAX_Y], query[AABB_MAX_Z]);
                const expected = boxes.live.filter(item => aabbOverlapsAabb(boxes.bounds, item * AABB_STRIDE, query, 0)).sort((a, b) => a - b);
                expect(Array.from(bvh.candidates.subarray(0, found)).sort((a, b) => a - b)).toEqual(expected);
            }
        }
        expect(insertTicks).toBeGreaterThan(CHURN_TICKS / 2);
        expect(rebuildTicks).toBeGreaterThan(0);
    });

    test("the same inserts, removals and moves give the same tree and pair order", () => {
        const first = new ChurningBoxes(CHURN_SEED), second = new ChurningBoxes(CHURN_SEED);
        const firstBvh = new ClusteredBvh(), secondBvh = new ClusteredBvh(), firstPairs = new PairList(), secondPairs = new PairList();
        for (let tick = 0; tick < CHURN_TICKS; tick++) {
            first.step(tick);
            second.step(tick);
            applyChanges(firstBvh, first);
            applyChanges(secondBvh, second);
            expect(secondBvh.rootNode).toBe(firstBvh.rootNode);
            firstBvh.candidatePairsInto(firstPairs);
            secondBvh.candidatePairsInto(secondPairs);
            expect(Array.from(secondPairs.pairA.subarray(0, secondPairs.pairCount))).toEqual(Array.from(firstPairs.pairA.subarray(0, firstPairs.pairCount)));
            expect(Array.from(secondPairs.pairB.subarray(0, secondPairs.pairCount))).toEqual(Array.from(firstPairs.pairB.subarray(0, firstPairs.pairCount)));
        }
    });

    test("spawns into a tree insert unless they are a large share of its items or the tree is empty", () => {
        const bvh = new ClusteredBvh(PLOC_WINDOW_RADIUS, REBUILD_AREA_FACTOR, SPAWN_SHARE), boxes = new MovingBoxes();
        expect(bvh.insertsCallForRebuild(1, 1)).toBe(true);
        expect(bvh.insertsCallForRebuild(0, ITEMS)).toBe(false);
        bvh.rebuild(boxes.bounds, boxes.items, ITEMS);
        expect(bvh.insertsCallForRebuild(ITEMS * SPAWN_SHARE, ITEMS)).toBe(false);
        expect(bvh.insertsCallForRebuild(ITEMS * SPAWN_SHARE + 1, ITEMS)).toBe(true);
    });

    test("a still tree rebuilds once the leaves inserted since its last build pass the churn share", () => {
        const boxes = new MovingBoxes(), bvh = new ClusteredBvh(PLOC_WINDOW_RADIUS, NEVER_LOOSE, SPAWN_REBUILD_SHARE, CHURN_REBUILD_SHARE);
        const allowed = Math.floor(ITEMS * CHURN_REBUILD_SHARE);
        bvh.rebuild(boxes.bounds, boxes.items, ITEMS);
        for (let item = 0; item < allowed; item++) {
            bvh.remove(item);
            bvh.insert(item, boxes.bounds);
        }
        expect(bvh.refitStillTight(boxes.bounds)).toBe(true);
        bvh.remove(allowed);
        bvh.insert(allowed, boxes.bounds);
        expect(bvh.refitStillTight(boxes.bounds)).toBe(false);
        bvh.rebuild(boxes.bounds, boxes.items, ITEMS);
        expect(bvh.refitStillTight(boxes.bounds)).toBe(true);
    });

    test("removing an absent item does nothing and inserting a present one moves its leaf", () => {
        const boxes = new MovingBoxes(), bvh = new ClusteredBvh();
        bvh.rebuild(boxes.bounds, boxes.items, ITEMS);
        bvh.remove(ITEMS + 1);
        expect(bvh.leaves).toBe(ITEMS);
        writeAabb(boxes.bounds, 0, -WORLD_UNITS, 0, 0, -WORLD_UNITS + 1, 1, 1);
        bvh.insert(0, boxes.bounds);
        expect(bvh.leaves).toBe(ITEMS);
        expect(bvh.candidatesInAabb(-WORLD_UNITS, 0, 0, -WORLD_UNITS, 0, 0)).toBe(1);
        expect(bvh.candidates[0]).toBe(0);
    });

    test("an empty tree has no pairs or candidates and stays tight", () => {
        const bvh = new ClusteredBvh(), pairs = new PairList();
        expect(bvh.refitStillTight(new Float64Array(0))).toBe(true);
        expect(treePairs(bvh, pairs)).toEqual([]);
        expect(bvh.candidatesInAabb(0, 0, 0, 1, 1, 1)).toBe(0);
    });
});
