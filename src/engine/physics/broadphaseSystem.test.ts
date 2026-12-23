import {describe, expect, test} from "../testing/harness";
import {casterIn, hitEntities, newWorldWithPhysics, physicsOf} from "../testing/physicsTestRig";
import {World} from "../core/world";
import type {Entity} from "../core/entity";
import {AABB_STRIDE} from "../datatypes/aabb";
import {Mulberry32Random} from "../math/randomSource";
import {Vec} from "../math/types/vec";
import {LocalPosition} from "../translation/localPosition";
import {CHURN_REBUILD_SHARE} from "./bvh/clusteredBvh";
import {sphereOverlapsAabb, writeAabb} from "./shapes/aabb";
import {sphereOverlapsSphere} from "./shapes/sphere";
import {SphereCollider} from "./sphereCollider";

const SEED = 99, CHURN_START = 100, CHURN_TICKS = 60, MAX_CHANGES_PER_TICK = 5, BURST_EVERY = 20, BURST_SPAWNS = 100, TELEPORT_CHANCE = 0.001;
const FIELD_UNITS = 40, DEPTH_UNITS = 6, MIN_RADIUS_UNITS = 0.5, MAX_RADIUS_UNITS = 2, MAX_STEP_UNITS = 0.1;
const QUERIES_PER_TICK = 8, QUERY_UNITS = 3;
const RADIUS = 1, POINT = 0, CROWD = 24, CROWD_SPACING_UNITS = 3, FAR_UNITS = 100, SPREAD_FACTOR = 10, OUTLIER_STEPS = 3, OUTLIER_STEP_UNITS = 5;
const DOUBLINGS = 120, TOUCHING_NEXT_SHARE = 0.4;
const HEAP = 100, NAN_SPHERES = 4;
const ORIGIN = Vec.alloc3(0, 0, 0), ALONG_X = Vec.alloc3(1, 0, 0);

interface Ball {
    readonly entity: Entity;
    readonly position: LocalPosition;
    readonly radius: number;
}

function sphereAt(world: World, x: number, radius: number = RADIUS, y: number = 0): Entity {
    return world.entityManager.createEntity("sphere", [new LocalPosition(x, y, 0), new SphereCollider(radius)]);
}

function crowdIn(world: World): Entity[] {
    return Array.from({length: CROWD}, (_, k) => sphereAt(world, k * CROWD_SPACING_UNITS));
}

function pairKeys(world: World): string[] {
    const physics = physicsOf(world), pairs = physics.pairs();
    return Array.from({length: pairs.pairCount}, (_, k) => [physics.entityOf(pairs.pairA[k]), physics.entityOf(pairs.pairB[k])].sort((a, b) => a - b).join("-"));
}

function slotPairs(world: World): number[] {
    const pairs = physicsOf(world).pairs();
    return Array.from({length: pairs.pairCount}, (_, k) => [pairs.pairA[k], pairs.pairB[k]]).flat();
}

function rebuildsOf(world: World): number {
    return physicsOf(world).broadphaseRebuilds;
}

class ChurningSpheres {
    public readonly balls: Ball[] = [];
    private readonly random = new Mulberry32Random(SEED);

    public constructor(private readonly world: World) {
        for (let k = 0; k < CHURN_START; k++) this.spawn();
    }

    public between(min: number, max: number): number {
        return min + this.random.next() * (max - min);
    }

    public step(tick: number): void {
        for (let k = this.upTo(MAX_CHANGES_PER_TICK); k > 0; k--) this.world.entityManager.destroyEntity(this.balls.splice(this.upTo(this.balls.length - 1), 1)[0].entity);
        for (let k = tick % BURST_EVERY === BURST_EVERY - 1 ? BURST_SPAWNS : this.upTo(MAX_CHANGES_PER_TICK); k > 0; k--) this.spawn();
        for (const {position} of this.balls) {
            const reach = this.random.next() < TELEPORT_CHANCE ? FIELD_UNITS : MAX_STEP_UNITS;
            position.x += this.between(-reach, reach);
            position.y += this.between(-reach, reach);
            position.z += this.between(-MAX_STEP_UNITS, MAX_STEP_UNITS);
        }
        this.world.step();
    }

    public touchingSphere(x: number, y: number, z: number, radius: number): Entity[] {
        return this.balls.filter(({position: p, radius: r}) => sphereOverlapsSphere(x, y, z, radius, p.x, p.y, p.z, r)).map(ball => ball.entity).sort((a, b) => a - b);
    }

    public touchingAabb(bounds: Float64Array): Entity[] {
        return this.balls.filter(({position: p, radius: r}) => sphereOverlapsAabb(p.x, p.y, p.z, r, bounds, 0)).map(ball => ball.entity).sort((a, b) => a - b);
    }

    public pairKeys(): string[] {
        return this.balls.flatMap(({entity, position: p, radius}) => this.touchingSphere(p.x, p.y, p.z, radius).filter(other => other > entity).map(other => `${entity}-${other}`)).sort();
    }

    private upTo(max: number): number {
        return Math.floor(this.between(0, max + 1));
    }

    private spawn(): void {
        const radius = Math.fround(this.between(MIN_RADIUS_UNITS, MAX_RADIUS_UNITS)), em = this.world.entityManager;
        const entity = em.createEntity("churner", [new LocalPosition(this.between(0, FIELD_UNITS), this.between(0, FIELD_UNITS), this.between(0, DEPTH_UNITS)), new SphereCollider(radius)]);
        this.balls.push({entity, radius, position: em.getComponent<LocalPosition>(entity, LocalPosition)!});
    }
}

describe("BroadphaseSystem", () => {
    test("spawns, despawns, bursts, moves and teleports over many ticks: queries and pairs equal brute force over the live owners", () => {
        const world = newWorldWithPhysics(), spheres = new ChurningSpheres(world), bounds = new Float64Array(AABB_STRIDE);
        for (let tick = 0; tick < CHURN_TICKS; tick++) {
            spheres.step(tick);
            const physics = physicsOf(world);
            expect(physics.latestSnapshot.bvh.leaves).toBe(spheres.balls.length);
            expect(pairKeys(world).sort()).toEqual(spheres.pairKeys());
            for (let q = 0; q < QUERIES_PER_TICK; q++) {
                const x = spheres.between(0, FIELD_UNITS), y = spheres.between(0, FIELD_UNITS), z = spheres.between(0, DEPTH_UNITS);
                expect(hitEntities(physics, physics.overlapSphere(x, y, z, QUERY_UNITS)).sort((a, b) => a - b)).toEqual(spheres.touchingSphere(x, y, z, QUERY_UNITS));
                writeAabb(bounds, 0, x - QUERY_UNITS, y - QUERY_UNITS, z - RADIUS, x + QUERY_UNITS, y + QUERY_UNITS, z + RADIUS);
                const [minX, minY, minZ, maxX, maxY, maxZ] = bounds;
                expect(hitEntities(physics, physics.overlapAABB(minX, minY, minZ, maxX, maxY, maxZ)).sort((a, b) => a - b)).toEqual(spheres.touchingAabb(bounds));
            }
        }
        expect(rebuildsOf(world)).toBeLessThan(CHURN_TICKS / 2);
    });

    test("the same spawns, despawns and moves give the same slot pairs and hits in the same order", () => {
        const first = newWorldWithPhysics(), second = newWorldWithPhysics(), firstSpheres = new ChurningSpheres(first), secondSpheres = new ChurningSpheres(second);
        const slotsHit = (world: World) => Array.from(physicsOf(world).hits.subarray(0, physicsOf(world).overlapSphere(FIELD_UNITS / 2, FIELD_UNITS / 2, 0, FIELD_UNITS)));
        for (let tick = 0; tick < CHURN_TICKS; tick++) {
            firstSpheres.step(tick);
            secondSpheres.step(tick);
            expect(slotPairs(second)).toEqual(slotPairs(first));
            expect(slotsHit(second)).toEqual(slotsHit(first));
        }
    });

    test("a still world only refits, a spawn into it is inserted, a burst of spawns or a spread rebuilds", () => {
        const world = newWorldWithPhysics(), crowd = crowdIn(world);
        world.step();
        world.step();
        const outlier = sphereAt(world, -FAR_UNITS);
        for (let steps = 0; steps < OUTLIER_STEPS; steps++) {
            world.step();
            expect(rebuildsOf(world)).toBe(1);
            expect(physicsOf(world).overlapSphere(-FAR_UNITS - steps * OUTLIER_STEP_UNITS, 0, 0, POINT)).toBe(1);
            world.entityManager.getComponent<LocalPosition>(outlier, LocalPosition)!.x -= OUTLIER_STEP_UNITS;
        }
        for (let k = 0; k < CROWD; k++) sphereAt(world, k * CROWD_SPACING_UNITS, RADIUS, FAR_UNITS);
        world.step();
        expect(rebuildsOf(world)).toBe(2);
        for (const entity of crowd) world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!.x *= SPREAD_FACTOR;
        world.step();
        expect(rebuildsOf(world)).toBe(3);
    });

    test("one owner replaced in place each tick of a still world rebuilds once the inserts pass the churn share", () => {
        const world = newWorldWithPhysics(), crowd = crowdIn(world), allowed = Math.floor(CROWD * CHURN_REBUILD_SHARE);
        world.step();
        const replaceInPlace = (k: number): void => {
            world.entityManager.destroyEntity(crowd[k]);
            sphereAt(world, k * CROWD_SPACING_UNITS);
            world.step();
        };
        for (let k = 0; k < allowed; k++) replaceInPlace(k);
        expect(rebuildsOf(world)).toBe(1);
        replaceInPlace(allowed);
        expect(rebuildsOf(world)).toBe(2);
    });

    test("a despawned owner is never returned, its slot goes to the next owner, and an emptied world fills again", () => {
        const world = newWorldWithPhysics(), em = world.entityManager, kept = sphereAt(world, 1), doomed = sphereAt(world, 0);
        world.step();
        expect(physicsOf(world).overlapSphere(-1, 0, 0, POINT)).toBe(1);
        const doomedSlot = physicsOf(world).hits[0];
        em.destroyEntity(doomed);
        world.step();
        expect([physicsOf(world).overlapSphere(-1, 0, 0, POINT), physicsOf(world).pairs().pairCount]).toEqual([0, 0]);
        expect(hitEntities(physicsOf(world), physicsOf(world).overlapSphere(2, 0, 0, POINT))).toEqual([kept]);
        const next = sphereAt(world, 20);
        world.step();
        expect(hitEntities(physicsOf(world), physicsOf(world).overlapSphere(20, 0, 0, POINT))).toEqual([next]);
        expect(physicsOf(world).hits[0]).toBe(doomedSlot);
        em.destroyEntity(kept);
        em.destroyEntity(next);
        world.step();
        expect([physicsOf(world).overlapSphere(0, 0, 0, FAR_UNITS), physicsOf(world).pairs().pairCount]).toEqual([0, 0]);
        const last = sphereAt(world, 0);
        world.step();
        expect(hitEntities(physicsOf(world), physicsOf(world).overlapSphere(0, 0, 0, FAR_UNITS))).toEqual([last]);
    });

    test("spheres each twice as far and as big as the one before, the deepest tree there is, are all paired, found and cast at", () => {
        const world = newWorldWithPhysics(), casts = casterIn(world);
        const spheres = Array.from({length: DOUBLINGS}, (_, k) => sphereAt(world, 2 ** k, TOUCHING_NEXT_SHARE * 2 ** k));
        world.step();
        const physics = physicsOf(world);
        expect(physics.pairs().pairCount).toBe(DOUBLINGS - 1);
        expect(physics.overlapSphere(0, 0, 0, 2 ** DOUBLINGS)).toBe(DOUBLINGS);
        expect(casts.raycast(ORIGIN, ALONG_X, Infinity)).toBe(true);
        expect(casts.hit.entity).toBe(spheres[0]);
        expect(Array.from({length: casts.raycastAll(ORIGIN, ALONG_X, Infinity)}, (_, k) => casts.entityAt(k))).toEqual(spheres);
    });

    test("a heap of spheres in one place pairs each with every other", () => {
        const world = newWorldWithPhysics();
        for (let k = 0; k < HEAP; k++) sphereAt(world, 0);
        world.step();
        expect(new Set(pairKeys(world)).size).toBe(HEAP * (HEAP - 1) / 2);
    });

    test("spheres at NaN positions neither hang the step nor hide the others", () => {
        const world = newWorldWithPhysics();
        for (let k = 0; k < NAN_SPHERES; k++) sphereAt(world, NaN);
        const sound = sphereAt(world, 2);
        world.step();
        expect(hitEntities(physicsOf(world), physicsOf(world).overlapSphere(2, 0, 0, RADIUS))).toEqual([sound]);
    });
});
