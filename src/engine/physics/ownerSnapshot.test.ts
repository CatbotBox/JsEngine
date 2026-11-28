import {describe, expect, test} from "../testing/harness";
import {entityIndexOf, makeEntityHandle} from "../core/entity";
import type {Entity} from "../core/entity";
import {Mulberry32Random} from "../math/randomSource";
import {MAT4_FLOATS} from "../math/mat4Layout";
import {LocalToWorld} from "../translation/localToWorld";
import {CHURN_REBUILD_SHARE, NO_LEAF} from "./bvh/clusteredBvh";
import {PairList} from "./bvh/pairList";
import {OwnerSnapshot} from "./ownerSnapshot";
import {ShapeRecords} from "./shapeRecords";
import {sphereOverlapsSphere} from "./shapes/sphere";

const GENERATION = 1;
const RADIUS = 1;
const QUERY = 0, ONE_QUERY = 1;
const SMALL_STEP_UNITS = 0.01;
const START = 0;
const NO_TURN_QW = 1, UNIT_SCALE = 1;
const CROWD = 24, SPACING_UNITS = 3, FAR_UNITS = 200, SPREAD_FACTOR = 10, DOOMED = 5, BURST_ROW_Y = 50;
const CHURN_TICKS = 120, CHURN_SEED = 4242, CHURN_START = 150, CHURN_WORLD_UNITS = 60, CHURN_STEP_UNITS = 0.4;
const MAX_SPAWNS_PER_TICK = 5, MAX_DESPAWNS_PER_TICK = 5, QUERIES_PER_TICK = 10, QUERY_RADIUS_UNITS = 3;
const MIN_RADIUS_UNITS = 0.3, MAX_RADIUS_UNITS = 1.5;
const RECYCLE_CHANCE = 0.5;
const KEEP_Z = false;
const SPHERE_X = 1, SPHERE_Y = 2;
const A = makeEntityHandle(1, GENERATION), B = makeEntityHandle(2, GENERATION), NEWCOMER = makeEntityHandle(CROWD + 1, GENERATION);

type Sphere = readonly [Entity, number, number];

function tick(snapshot: OwnerSnapshot, spheres: readonly Sphere[], radius: (owner: Entity) => number = () => RADIUS): void {
    const matrix = new Float32Array(MAT4_FLOATS);
    snapshot.beginGather(KEEP_Z);
    for (const [owner, x, y] of spheres) {
        LocalToWorld.fromTRSAt(matrix, START, x, y, 0, 0, 0, 0, NO_TURN_QW, UNIT_SCALE, UNIT_SCALE, UNIT_SCALE);
        snapshot.addSphere(owner, matrix, START, radius(owner));
    }
    snapshot.finishGather();
    snapshot.updateBroadphase();
}

function ownersNear(snapshot: OwnerSnapshot, x: number, y: number = 0, radius: number = RADIUS): Entity[] {
    const query = new ShapeRecords(ONE_QUERY);
    query.setSphere(QUERY, x, y, 0, radius);
    const found = snapshot.ownersOverlapping(query, QUERY, x - radius, y - radius, -radius, x + radius, y + radius, radius);
    return Array.from(snapshot.hits.subarray(0, found), slot => snapshot.slots.entityOf[slot] as Entity);
}

function row(count: number, firstIndex: number, y: number = 0): Sphere[] {
    return Array.from({length: count}, (_, i): Sphere => [makeEntityHandle(firstIndex + i, GENERATION), i * SPACING_UNITS, y]);
}

function entityPairs(snapshot: OwnerSnapshot, pairs: PairList): string[] {
    snapshot.overlappingPairsInto(pairs);
    const entityOf = snapshot.slots.entityOf;
    return Array.from({length: pairs.pairCount}, (_, k) => [entityOf[pairs.pairA[k]], entityOf[pairs.pairB[k]]].sort((a, b) => a - b).join("-")).sort();
}

class ChurningOwners {
    public readonly spheres: [Entity, number, number][] = [];
    public readonly radii = new Map<Entity, number>();
    private readonly random = new Mulberry32Random(CHURN_SEED);
    private readonly freeIndices: number[] = [];
    private readonly generations = new Map<number, number>();
    private nextIndex = 1;

    public constructor() {
        for (let i = 0; i < CHURN_START; i++) this.spawn();
    }

    public between(min: number, max: number): number {
        return min + this.random.next() * (max - min);
    }

    public step(): void {
        const despawns = Math.floor(this.between(0, MAX_DESPAWNS_PER_TICK + 1));
        for (let k = 0; k < despawns && this.spheres.length > 0; k++) this.despawn(Math.floor(this.between(0, this.spheres.length)));
        const spawns = Math.floor(this.between(0, MAX_SPAWNS_PER_TICK + 1));
        for (let k = 0; k < spawns; k++) this.spawn();
        for (const sphere of this.spheres) {
            sphere[SPHERE_X] = Math.fround(sphere[SPHERE_X] + this.between(-CHURN_STEP_UNITS, CHURN_STEP_UNITS));
            sphere[SPHERE_Y] = Math.fround(sphere[SPHERE_Y] + this.between(-CHURN_STEP_UNITS, CHURN_STEP_UNITS));
        }
    }

    public ownersTouching(x: number, y: number, radius: number): Entity[] {
        return this.spheres.filter(([owner, sx, sy]) => sphereOverlapsSphere(x, y, 0, radius, sx, sy, 0, this.radii.get(owner)!)).map(([owner]) => owner).sort((a, b) => a - b);
    }

    public bruteForcePairs(): string[] {
        const keys: string[] = [], spheres = this.spheres;
        for (let a = 0; a < spheres.length; a++) {
            for (let b = a + 1; b < spheres.length; b++) {
                const [ea, ax, ay] = spheres[a], [eb, bx, by] = spheres[b];
                if (sphereOverlapsSphere(ax, ay, 0, this.radii.get(ea)!, bx, by, 0, this.radii.get(eb)!)) keys.push([ea, eb].sort((p, q) => p - q).join("-"));
            }
        }
        return keys.sort();
    }

    private spawn(): void {
        const recycles = this.freeIndices.length > 0 && this.random.next() < RECYCLE_CHANCE;
        const index = recycles ? this.freeIndices.shift()! : this.nextIndex++;
        const generation = (this.generations.get(index) ?? 0) + 1;
        this.generations.set(index, generation);
        const owner = makeEntityHandle(index, generation);
        this.radii.set(owner, Math.fround(this.between(MIN_RADIUS_UNITS, MAX_RADIUS_UNITS)));
        this.spheres.push([owner, Math.fround(this.between(0, CHURN_WORLD_UNITS)), Math.fround(this.between(0, CHURN_WORLD_UNITS))]);
    }

    private despawn(at: number): void {
        const [owner] = this.spheres.splice(at, 1)[0];
        this.freeIndices.push(entityIndexOf(owner));
    }
}

describe("OwnerSnapshot", () => {
    test("a spawn into an existing tree is inserted, small moves only refit", () => {
        const snapshot = new OwnerSnapshot(), crowd = row(CROWD, 1);
        tick(snapshot, crowd);
        expect(snapshot.rebuilds).toBe(1);
        tick(snapshot, crowd.map(([owner, x, y]): Sphere => [owner, x + SMALL_STEP_UNITS, y]));
        tick(snapshot, [...crowd, [NEWCOMER, -FAR_UNITS, 0]]);
        expect(snapshot.rebuilds).toBe(1);
        expect(ownersNear(snapshot, -FAR_UNITS)).toEqual([NEWCOMER]);
        expect(snapshot.bvh.leaves).toBe(CROWD + 1);
    });

    test("a burst of spawns above the spawn share rebuilds instead of inserting", () => {
        const snapshot = new OwnerSnapshot(), crowd = row(CROWD, 1);
        tick(snapshot, crowd);
        tick(snapshot, [...crowd, ...row(CROWD, CROWD + 1, BURST_ROW_Y)]);
        expect(snapshot.rebuilds).toBe(2);
        expect(ownersNear(snapshot, 0, BURST_ROW_Y)).toEqual([NEWCOMER]);
    });

    test("a tree made loose by motion still rebuilds", () => {
        const snapshot = new OwnerSnapshot(), crowd = row(CROWD, 1);
        tick(snapshot, crowd);
        tick(snapshot, crowd.map(([owner, x, y]): Sphere => [owner, x * SPREAD_FACTOR, y]));
        expect(snapshot.rebuilds).toBe(2);
    });

    test("one owner replaced in place each tick of a still world rebuilds once the inserts pass the churn share", () => {
        const snapshot = new OwnerSnapshot(), crowd = row(CROWD, 1), allowed = Math.floor(CROWD * CHURN_REBUILD_SHARE);
        tick(snapshot, crowd);
        const replaceInPlace = (k: number) => crowd[k] = [makeEntityHandle(CROWD + 1 + k, GENERATION), crowd[k][SPHERE_X], crowd[k][SPHERE_Y]];
        for (let k = 0; k < allowed; k++) {
            replaceInPlace(k);
            tick(snapshot, crowd);
        }
        expect(snapshot.rebuilds).toBe(1);
        replaceInPlace(allowed);
        tick(snapshot, crowd);
        expect(snapshot.rebuilds).toBe(2);
    });

    test("a despawned owner is never returned and keeps no pairs", () => {
        const snapshot = new OwnerSnapshot(), pairs = new PairList();
        tick(snapshot, [[A, 0, 0], [B, 1, 0]]);
        snapshot.overlappingPairsInto(pairs);
        expect(pairs.pairCount).toBe(1);
        tick(snapshot, [[A, 0, 0]]);
        expect(ownersNear(snapshot, 1)).toEqual([A]);
        snapshot.overlappingPairsInto(pairs);
        expect(pairs.pairCount).toBe(0);
    });

    test("a slot freed by a despawn and reused in a later tick is found at its new place, never at the old one", () => {
        const snapshot = new OwnerSnapshot(), pairs = new PairList(), crowd = row(CROWD, 1);
        const [doomed, doomedX] = crowd[DOOMED], survivors = crowd.filter(([owner]) => owner !== doomed);
        tick(snapshot, crowd);
        const doomedSlot = snapshot.slots.slotOf(doomed);
        tick(snapshot, survivors);
        expect(ownersNear(snapshot, doomedX)).toEqual([]);
        tick(snapshot, [...survivors, [NEWCOMER, FAR_UNITS, 0]]);
        expect(snapshot.rebuilds).toBe(1);
        expect(snapshot.slots.slotOf(NEWCOMER)).toBe(doomedSlot);
        expect(ownersNear(snapshot, FAR_UNITS)).toEqual([NEWCOMER]);
        expect(ownersNear(snapshot, doomedX)).toEqual([]);
        expect(entityPairs(snapshot, pairs).filter(key => key.split("-").includes(String(NEWCOMER)))).toEqual([]);
    });

    test("removing every owner empties the tree and the next owners rebuild it", () => {
        const snapshot = new OwnerSnapshot(), crowd = row(CROWD, 1);
        tick(snapshot, crowd);
        tick(snapshot, []);
        expect(snapshot.bvh.leaves).toBe(0);
        expect(ownersNear(snapshot, 0)).toEqual([]);
        tick(snapshot, [[NEWCOMER, 0, 0]]);
        expect(snapshot.rebuilds).toBe(2);
        expect(ownersNear(snapshot, 0)).toEqual([NEWCOMER]);
    });

    test("spawns, despawns, recycled handles and moves keep one leaf per live slot and match brute force", () => {
        const snapshot = new OwnerSnapshot(), owners = new ChurningOwners(), pairs = new PairList(), radius = (owner: Entity) => owners.radii.get(owner)!;
        for (let t = 0; t < CHURN_TICKS; t++) {
            owners.step();
            tick(snapshot, owners.spheres, radius);
            const slots = snapshot.slots, bvh = snapshot.bvh;
            const mismatched = Array.from({length: slots.slotEnd}, (_, slot) => slot).filter(slot => (bvh.leafOf(slot) !== NO_LEAF) !== slots.isLive(slot));
            expect(mismatched).toEqual([]);
            expect(bvh.leaves).toBe(owners.spheres.length);
            expect(entityPairs(snapshot, pairs)).toEqual(owners.bruteForcePairs());
            for (let q = 0; q < QUERIES_PER_TICK; q++) {
                const x = owners.between(0, CHURN_WORLD_UNITS), y = owners.between(0, CHURN_WORLD_UNITS);
                const found = ownersNear(snapshot, x, y, QUERY_RADIUS_UNITS).sort((a, b) => a - b);
                expect(found).toEqual(owners.ownersTouching(x, y, QUERY_RADIUS_UNITS));
            }
        }
        expect(snapshot.rebuilds).toBeLessThan(CHURN_TICKS / 2);
    });
});
