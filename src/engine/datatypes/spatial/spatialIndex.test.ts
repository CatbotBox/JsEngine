import {describe, expect, test} from "../../testing/harness";
import {Dice} from "../../testing/dice";
import {AABB} from "../aabb";
import {LinearIndex} from "./linearIndex";
import {ObjectOctree} from "./objectOctree";
import type {QueryHit, SpatialIndex} from "./spatialIndex";

const WORLD = AABB.of(-1e6, -1e6, -1e6, 1e6, 1e6, 1e6);
const SUBDIVIDES_EARLY = {capacity: 2, maxDepth: 6};
const BATCHES = 6;
const BOXES_PER_BATCH = 40;
const ONE_NODE = 1;

const INDEXES: ReadonlyArray<readonly [string, () => SpatialIndex<number>]> = [
    ["LinearIndex", () => new LinearIndex<number>()],
    ["ObjectOctree", () => new ObjectOctree<number>()],
    ["ObjectOctree that subdivides early", () => new ObjectOctree<number>(SUBDIVIDES_EARLY)],
];

interface Batch {
    readonly bounds: AABB[];
    readonly payloads: number[];
}

function randomBatch(dice: Dice, batch: number): Batch {
    const bounds = Array.from({length: BOXES_PER_BATCH}, () => {
        const x = dice.signedUpTo(150), y = dice.signedUpTo(150), z = dice.signedUpTo(20), side = 1 + dice.upTo(6);
        return AABB.of(x, y, z, x + side, y + side, z + side);
    });
    return {bounds, payloads: bounds.map((_, box) => batch * BOXES_PER_BATCH + box)};
}

function found(index: SpatialIndex<number>, range: AABB): number[] {
    const hits: QueryHit<number>[] = [], count = index.query(range, hits);
    return hits.slice(0, count).map(hit => hit.payload).sort((a, b) => a - b);
}

for (const [name, create] of INDEXES) {
    describe(name, () => {
        test("queries find what a scan of the boxes finds, as batches are added, replaced and removed", () => {
            const dice = new Dice(0x5EED), index = create(), batches = new Map<number, Batch>();
            const expectSameAsScan = () => {
                const all = [...batches.values()];
                expect(index.count).toBe(all.length * BOXES_PER_BATCH);
                for (const half of [5, 40, 400]) {
                    const x = dice.signedUpTo(100), y = dice.signedUpTo(100), range = AABB.of(x - half, y - half, -half, x + half, y + half, half);
                    const inRange = all.flatMap(({bounds, payloads}) => payloads.filter((_, box) => AABB.intersects(bounds[box], range)));
                    expect(found(index, range)).toEqual(inRange.sort((a, b) => a - b));
                }
            };
            for (let batch = 0; batch < BATCHES; batch++) {
                const added = randomBatch(dice, batch);
                index.insertBatch(batch, added.bounds, added.payloads);
                batches.set(batch, added);
            }
            expectSameAsScan();
            for (const batch of [1, 4]) {
                const replacement = randomBatch(dice, batch);
                index.replaceBatch(batch, replacement.bounds, replacement.payloads);
                batches.set(batch, replacement);
            }
            expectSameAsScan();
            for (const batch of [0, 3, 999]) {
                index.removeBatch(batch);
                batches.delete(batch);
            }
            expectSameAsScan();
        });

        test("a hit carries the box and its payload, and the caller's records are reused", () => {
            const index = create(), hits: QueryHit<number>[] = [];
            index.insertBatch(1, [AABB.of(1, 2, 3, 4, 5, 6)], [42]);
            expect(index.query(WORLD, hits)).toBe(1);
            const first = hits[0];
            expect(first).toEqual({xMin: 1, yMin: 2, zMin: 3, xMax: 4, yMax: 5, zMax: 6, payload: 42});
            expect(index.query(WORLD, hits)).toBe(1);
            expect(hits[0]).toBe(first);
        });

        test("it takes boxes far outside its first extent, and works again after clear", () => {
            const index = create();
            index.insertBatch(1, [AABB.of(0, 0, 0, 1, 1, 1)], [1]);
            index.insertBatch(2, [AABB.of(50_000, -50_000, 0, 50_001, -49_999, 1)], [2]);
            expect(found(index, WORLD)).toEqual([1, 2]);
            expect(found(index, AABB.of(49_999, -50_001, -1, 50_002, -49_998, 2))).toEqual([2]);

            index.clear();
            expect([index.count, found(index, WORLD)]).toEqual([0, []]);
            index.insertBatch(1, [AABB.of(0, 0, 0, 1, 1, 1)], [9]);
            expect(found(index, WORLD)).toEqual([9]);
        });
    });
}

describe("ObjectOctree nodes", () => {
    test("replacing a batch does not grow the tree, and removing it collapses the tree to one node", () => {
        const octree = new ObjectOctree<number>(SUBDIVIDES_EARLY), {bounds, payloads} = randomBatch(new Dice(7), 0);
        octree.insertBatch(1, bounds, payloads);
        const nodes = octree.nodeCount;
        expect(nodes > ONE_NODE).toBe(true);
        for (let round = 0; round < 20; round++) octree.replaceBatch(1, bounds, payloads);
        expect(octree.nodeCount).toBe(nodes);
        octree.removeBatch(1);
        expect(octree.nodeCount).toBe(ONE_NODE);
    });
});
