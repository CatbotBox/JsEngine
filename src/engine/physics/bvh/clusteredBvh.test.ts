import {describe, expect, test} from "../../testing/harness";
import {AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z, AABB_STRIDE} from "../../datatypes/aabb";
import {Mulberry32Random} from "../../math/randomSource";
import {aabbOverlapsAabb, writeAabb} from "../shapes/aabb";
import {ClusteredBvh, PLOC_WINDOW_RADIUS} from "./clusteredBvh";
import {PairList} from "./pairList";

const ITEMS = 400, TICKS = 80, QUERIES_PER_TICK = 20;
const WORLD_UNITS = 60, MAX_HALF_UNITS = 2, MAX_STEP_UNITS = 0.6, QUERY_HALF_UNITS = 4;
const SEED = 1127;
const NEVER_LOOSE = Infinity;
const SPREAD_FACTOR = 10;
const EVERY_OTHER = 2;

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

    test("an empty tree has no pairs or candidates and stays tight", () => {
        const bvh = new ClusteredBvh(), pairs = new PairList();
        expect(bvh.refitStillTight(new Float64Array(0))).toBe(true);
        expect(treePairs(bvh, pairs)).toEqual([]);
        expect(bvh.candidatesInAabb(0, 0, 0, 1, 1, 1)).toBe(0);
    });
});
