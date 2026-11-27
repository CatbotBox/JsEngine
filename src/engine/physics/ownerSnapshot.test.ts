import {describe, expect, test} from "../testing/harness";
import {makeEntityHandle} from "../core/entity";
import type {Entity} from "../core/entity";
import {MAT4_FLOATS} from "../math/mat4Layout";
import {LocalToWorld} from "../translation/localToWorld";
import {PairList} from "./bvh/pairList";
import {OwnerSnapshot} from "./ownerSnapshot";
import {ShapeRecords} from "./shapeRecords";

const GENERATION = 1;
const RADIUS = 1;
const QUERY = 0, ONE_QUERY = 1;
const SMALL_STEP_UNITS = 0.01;
const START = 0;
const NO_TURN_QW = 1, UNIT_SCALE = 1;
const A = makeEntityHandle(1, GENERATION), B = makeEntityHandle(2, GENERATION), C = makeEntityHandle(3, GENERATION);

function tick(snapshot: OwnerSnapshot, spheres: readonly [Entity, number][]): void {
    const matrix = new Float32Array(MAT4_FLOATS);
    snapshot.beginGather();
    for (const [owner, x] of spheres) {
        LocalToWorld.fromTRSAt(matrix, START, x, 0, 0, 0, 0, 0, NO_TURN_QW, UNIT_SCALE, UNIT_SCALE, UNIT_SCALE);
        snapshot.addSphere(owner, matrix, START, RADIUS);
    }
    snapshot.finishGather();
    snapshot.updateBroadphase();
}

function ownersNear(snapshot: OwnerSnapshot, x: number): Entity[] {
    const query = new ShapeRecords(ONE_QUERY);
    query.setSphere(QUERY, x, 0, 0, RADIUS);
    const found = snapshot.ownersOverlapping(query, QUERY, x - RADIUS, -RADIUS, -RADIUS, x + RADIUS, RADIUS, RADIUS);
    return Array.from(snapshot.hits.subarray(0, found), slot => snapshot.slots.entityOf[slot] as Entity);
}

describe("OwnerSnapshot", () => {
    test("a spawn rebuilds the tree, small moves only refit it", () => {
        const snapshot = new OwnerSnapshot();
        tick(snapshot, [[A, 0], [B, 5]]);
        expect(snapshot.rebuilds).toBe(1);
        tick(snapshot, [[A, SMALL_STEP_UNITS], [B, 5]]);
        expect(snapshot.rebuilds).toBe(1);
        tick(snapshot, [[A, SMALL_STEP_UNITS], [B, 5], [C, 10]]);
        expect(snapshot.rebuilds).toBe(2);
    });

    test("a despawned owner is never returned and keeps no pairs", () => {
        const snapshot = new OwnerSnapshot(), pairs = new PairList();
        tick(snapshot, [[A, 0], [B, 1]]);
        snapshot.overlappingPairsInto(pairs);
        expect(pairs.pairCount).toBe(1);
        tick(snapshot, [[A, 0]]);
        expect(ownersNear(snapshot, 1)).toEqual([A]);
        snapshot.overlappingPairsInto(pairs);
        expect(pairs.pairCount).toBe(0);
    });

    test("a slot freed by a despawn is reused by the next owner", () => {
        const snapshot = new OwnerSnapshot();
        tick(snapshot, [[A, 0], [B, 5]]);
        const slotOfB = snapshot.slots.slotOf(B);
        tick(snapshot, [[A, 0]]);
        tick(snapshot, [[A, 0], [C, 8]]);
        expect(snapshot.slots.slotOf(C)).toBe(slotOfB);
        expect(ownersNear(snapshot, 8)).toEqual([C]);
        expect(ownersNear(snapshot, 5)).toEqual([]);
    });
});
