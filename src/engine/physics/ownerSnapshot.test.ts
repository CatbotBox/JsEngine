import {describe, expect, test} from "../testing/harness";
import {makeEntityHandle} from "../core/entity";
import type {Entity} from "../core/entity";
import {Mulberry32Random} from "../math/randomSource";
import {MAT4_FLOATS} from "../math/mat4Layout";
import {LocalToWorld} from "../translation/localToWorld";
import {PairList} from "./bvh/pairList";
import {ownersOverlap} from "./ownerOverlaps";
import {OwnerSnapshot} from "./ownerSnapshot";
import {BOX_STRIDE} from "./shapes/box";
import {writeBoxFromMatrix} from "./shapes/boxFromMatrix";
import {boxOverlapsBox} from "./shapes/boxOverlap";

const GENERATION = 1;
const START = 0, UNIT_SCALE = 1, UNIT_HALF = 1;
const KEEP_Z = false;
const NO_CANDIDATE_FILTER = null;
const BOUNDARY_TRIALS = 24, BOUNDARY_SEED = 1, BOUNDARY_SPREAD_UNITS = 2, BISECTION_STEPS = 200, MAX_HALF_UNITS = 4;
const NO_HALF = -1;
const A = makeEntityHandle(1, GENERATION), B = makeEntityHandle(2, GENERATION);

function ownersTouching(snapshot: OwnerSnapshot, owner: Entity): Entity[] {
    const found = snapshot.ownersOverlappingOwner(snapshot.slots.slotOf(owner), NO_CANDIDATE_FILTER, snapshot.hits);
    return Array.from(snapshot.hits.subarray(0, found), slot => snapshot.slots.entityOf[slot] as Entity);
}

function turnedBoxMatrix(random: Mulberry32Random, x: number, y: number, z: number): Float32Array {
    const matrix = new Float32Array(MAT4_FLOATS), q = [random.next() - 0.5, random.next() - 0.5, random.next() - 0.5, random.next() - 0.5];
    const length = Math.hypot(q[0], q[1], q[2], q[3]);
    LocalToWorld.fromTRSAt(matrix, START, x, y, z, q[0] / length, q[1] / length, q[2] / length, q[3] / length, UNIT_SCALE, UNIT_SCALE, UNIT_SCALE);
    return matrix;
}

function halfWhereBoxOrderMatters(lower: Float32Array, higher: Float32Array): number {
    const a = new Float64Array(BOX_STRIDE), b = new Float64Array(BOX_STRIDE);
    writeBoxFromMatrix(lower, START, UNIT_HALF, UNIT_HALF, UNIT_HALF, a, START);
    const overlapsAt = (half: number): boolean => {
        writeBoxFromMatrix(higher, START, half, half, half, b, START);
        return boxOverlapsBox(a, START, b, START);
    };
    let apart = 0, touching = MAX_HALF_UNITS;
    if (overlapsAt(apart) || !overlapsAt(touching)) return NO_HALF;
    for (let step = 0; step < BISECTION_STEPS; step++) {
        const middle = (apart + touching) / 2;
        if (middle === apart || middle === touching) break;
        if (overlapsAt(middle)) touching = middle;
        else apart = middle;
    }
    for (const half of [apart, touching]) {
        if (overlapsAt(half) !== boxOverlapsBox(b, START, a, START)) return half;
    }
    return NO_HALF;
}

describe("OwnerSnapshot", () => {
    test("owner overlaps test the lower slot first, so both sides agree with pairs() where box order changes the answer", () => {
        const random = new Mulberry32Random(BOUNDARY_SEED), between = (min: number, max: number) => min + random.next() * (max - min);
        const spread = () => between(-BOUNDARY_SPREAD_UNITS, BOUNDARY_SPREAD_UNITS);
        let orderChangedAnswer = 0;
        for (let trial = 0; trial < BOUNDARY_TRIALS; trial++) {
            const lower = turnedBoxMatrix(random, 0, 0, 0);
            const higher = turnedBoxMatrix(random, spread(), spread(), spread());
            const half = halfWhereBoxOrderMatters(lower, higher);
            if (half === NO_HALF) continue;
            const snapshot = new OwnerSnapshot(), pairs = new PairList();
            snapshot.beginGather(KEEP_Z);
            snapshot.addBox(A, lower, START, UNIT_HALF, UNIT_HALF, UNIT_HALF);
            snapshot.addBox(B, higher, START, half, half, half);
            snapshot.finishGather();
            snapshot.updateBroadphase();
            snapshot.overlappingPairsInto(pairs);
            const paired = pairs.pairCount === 1, slots = snapshot.slots;
            if (ownersOverlap(snapshot.parts, slots, slots.slotOf(B), slots.slotOf(A)) !== paired) orderChangedAnswer++;
            expect(ownersTouching(snapshot, A)).toEqual(paired ? [B] : []);
            expect(ownersTouching(snapshot, B)).toEqual(paired ? [A] : []);
        }
        expect(orderChangedAnswer).toBeGreaterThan(0);
    });
});
