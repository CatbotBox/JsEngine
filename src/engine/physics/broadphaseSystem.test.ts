import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {createSystems} from "../core/createSystems";
import {World} from "../core/world";
import type {Entity} from "../core/entity";
import {AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z, AABB_STRIDE} from "../datatypes/aabb";
import {Mulberry32Random} from "../math/randomSource";
import {LocalPosition} from "../translation/localPosition";
import {PHYSICS_SYSTEMS} from "./physicsSystems";
import {PhysicsWorld} from "./physicsWorld";
import {sphereOverlapsAabb, writeAabb} from "./shapes/aabb";
import {sphereOverlapsSphere} from "./shapes/sphere";
import {SphereCollider} from "./sphereCollider";

const MOVERS = 150, TICKS = 60, SEED = 99;
const WORLD_UNITS = 40, MIN_RADIUS_UNITS = 0.5, MAX_RADIUS_UNITS = 2, MAX_STEP_UNITS = 0.3;
const RADIUS = 1;
const CROWD = 24, CROWD_SPACING_UNITS = 3, BURST_ROW_Y = 50;
const CHURN_TICKS = 80, CHURN_START = 120, MAX_SPAWNS_PER_TICK = 4, MAX_DESPAWNS_PER_TICK = 4;
const QUERIES_PER_TICK = 8, QUERY_RADIUS_UNITS = 3, QUERY_HALF_UNITS = 2.5;
const DEPTH_HALF_UNITS = 1;

function newWorldWithPhysics(): World {
    const world = new World({platform: new MemoryPlatform()});
    createSystems(world, PHYSICS_SYSTEMS);
    return world;
}

function sphereAt(world: World, x: number, radius: number = RADIUS): Entity {
    return world.entityManager.createEntity("sphere", [new LocalPosition(x, 0, 0), new SphereCollider(radius)]);
}

function physicsOf(world: World): PhysicsWorld {
    return world.resources.get(PhysicsWorld);
}

function pairKeys(world: World): string[] {
    const physics = physicsOf(world), pairs = physics.pairs();
    return Array.from({length: pairs.pairCount}, (_, k) => [physics.entityOf(pairs.pairA[k]), physics.entityOf(pairs.pairB[k])].sort((a, b) => a - b).join("-"));
}

class Movers {
    public readonly positions: LocalPosition[] = [];
    public readonly radii: number[] = [];
    public readonly entities: Entity[] = [];
    private readonly random = new Mulberry32Random(SEED);

    public constructor(world: World) {
        for (let i = 0; i < MOVERS; i++) {
            const radius = this.between(MIN_RADIUS_UNITS, MAX_RADIUS_UNITS);
            const entity = world.entityManager.createEntity("mover", [new LocalPosition(this.between(0, WORLD_UNITS), this.between(0, WORLD_UNITS), 0), new SphereCollider(radius)]);
            this.entities.push(entity);
            this.radii.push(radius);
            this.positions.push(world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!);
        }
    }

    public step(): void {
        for (const position of this.positions) {
            position.x += this.between(-MAX_STEP_UNITS, MAX_STEP_UNITS);
            position.y += this.between(-MAX_STEP_UNITS, MAX_STEP_UNITS);
        }
    }

    public bruteForceKeys(): string[] {
        const keys: string[] = [], p = this.positions, r = this.radii;
        for (let a = 0; a < MOVERS; a++) {
            for (let b = a + 1; b < MOVERS; b++) {
                if (sphereOverlapsSphere(p[a].x, p[a].y, 0, r[a], p[b].x, p[b].y, 0, r[b])) keys.push([this.entities[a], this.entities[b]].sort((x, y) => x - y).join("-"));
            }
        }
        return keys.sort();
    }

    private between(min: number, max: number): number {
        return min + this.random.next() * (max - min);
    }
}

class ChurningSpheres {
    public readonly entities: Entity[] = [];
    public readonly positions: LocalPosition[] = [];
    public readonly radii: number[] = [];
    private readonly random = new Mulberry32Random(SEED);

    public constructor(private readonly world: World) {
        for (let i = 0; i < CHURN_START; i++) this.spawn();
    }

    public between(min: number, max: number): number {
        return min + this.random.next() * (max - min);
    }

    public step(): void {
        const despawns = Math.floor(this.between(0, MAX_DESPAWNS_PER_TICK + 1));
        for (let k = 0; k < despawns && this.entities.length > 0; k++) this.despawn(Math.floor(this.between(0, this.entities.length)));
        const spawns = Math.floor(this.between(0, MAX_SPAWNS_PER_TICK + 1));
        for (let k = 0; k < spawns; k++) this.spawn();
        for (const position of this.positions) {
            position.x += this.between(-MAX_STEP_UNITS, MAX_STEP_UNITS);
            position.y += this.between(-MAX_STEP_UNITS, MAX_STEP_UNITS);
        }
    }

    public touchingSphere(x: number, y: number, radius: number): Entity[] {
        return this.entities.filter((_, i) => sphereOverlapsSphere(x, y, 0, radius, this.positions[i].x, this.positions[i].y, 0, this.radii[i])).sort((a, b) => a - b);
    }

    public touchingAabb(bounds: Float64Array): Entity[] {
        return this.entities.filter((_, i) => sphereOverlapsAabb(this.positions[i].x, this.positions[i].y, 0, this.radii[i], bounds, 0)).sort((a, b) => a - b);
    }

    public bruteForceKeys(): string[] {
        const keys: string[] = [], p = this.positions, r = this.radii;
        for (let a = 0; a < p.length; a++) {
            for (let b = a + 1; b < p.length; b++) {
                if (sphereOverlapsSphere(p[a].x, p[a].y, 0, r[a], p[b].x, p[b].y, 0, r[b])) keys.push([this.entities[a], this.entities[b]].sort((x, y) => x - y).join("-"));
            }
        }
        return keys.sort();
    }

    private spawn(): void {
        const radius = Math.fround(this.between(MIN_RADIUS_UNITS, MAX_RADIUS_UNITS)), em = this.world.entityManager;
        const entity = em.createEntity("churner", [new LocalPosition(this.between(0, WORLD_UNITS), this.between(0, WORLD_UNITS), 0), new SphereCollider(radius)]);
        this.entities.push(entity);
        this.radii.push(radius);
        this.positions.push(em.getComponent<LocalPosition>(entity, LocalPosition)!);
    }

    private despawn(at: number): void {
        this.world.entityManager.destroyEntity(this.entities[at]);
        this.entities.splice(at, 1);
        this.positions.splice(at, 1);
        this.radii.splice(at, 1);
    }
}

function hitEntities(physics: PhysicsWorld, count: number): Entity[] {
    return Array.from(physics.hits.subarray(0, count), slot => physics.entityOf(slot));
}

describe("BroadphaseSystem", () => {
    test("a mostly refitted tree matches brute force over many moving ticks", () => {
        const world = newWorldWithPhysics(), movers = new Movers(world);
        for (let tick = 0; tick < TICKS; tick++) {
            movers.step();
            world.step();
            expect(pairKeys(world).sort()).toEqual(movers.bruteForceKeys());
        }
        expect(physicsOf(world).broadphaseRebuilds).toBeLessThan(TICKS / 2);
    });

    test("a spawn into a populated world is inserted, a burst of spawns rebuilds, a still world only refits", () => {
        const world = newWorldWithPhysics();
        for (let i = 0; i < CROWD; i++) sphereAt(world, i * CROWD_SPACING_UNITS);
        world.step();
        world.step();
        expect(physicsOf(world).broadphaseRebuilds).toBe(1);
        sphereAt(world, -WORLD_UNITS);
        world.step();
        expect(physicsOf(world).broadphaseRebuilds).toBe(1);
        expect(physicsOf(world).overlapSphere(-WORLD_UNITS, 0, 0, RADIUS)).toBe(1);
        for (let i = 0; i < CROWD; i++) world.entityManager.createEntity("burst", [new LocalPosition(i * CROWD_SPACING_UNITS, BURST_ROW_Y, 0), new SphereCollider(RADIUS)]);
        world.step();
        expect(physicsOf(world).broadphaseRebuilds).toBe(2);
    });

    test("spawns, despawns and moves over many ticks: queries and pairs equal brute force over the live owners", () => {
        const world = newWorldWithPhysics(), spheres = new ChurningSpheres(world), bounds = new Float64Array(AABB_STRIDE);
        for (let tick = 0; tick < CHURN_TICKS; tick++) {
            spheres.step();
            world.step();
            const physics = physicsOf(world), keys = pairKeys(world);
            expect(new Set(keys).size).toBe(keys.length);
            expect(keys.sort()).toEqual(spheres.bruteForceKeys());
            for (let q = 0; q < QUERIES_PER_TICK; q++) {
                const x = spheres.between(0, WORLD_UNITS), y = spheres.between(0, WORLD_UNITS);
                const sphereHits = hitEntities(physics, physics.overlapSphere(x, y, 0, QUERY_RADIUS_UNITS));
                expect(new Set(sphereHits).size).toBe(sphereHits.length);
                expect(sphereHits.sort((a, b) => a - b)).toEqual(spheres.touchingSphere(x, y, QUERY_RADIUS_UNITS));
                writeAabb(bounds, 0, x - QUERY_HALF_UNITS, y - QUERY_HALF_UNITS, -DEPTH_HALF_UNITS, x + QUERY_HALF_UNITS, y + QUERY_HALF_UNITS, DEPTH_HALF_UNITS);
                const boxHits = hitEntities(physics, physics.overlapAABB(bounds[AABB_MIN_X], bounds[AABB_MIN_Y], bounds[AABB_MIN_Z], bounds[AABB_MAX_X], bounds[AABB_MAX_Y], bounds[AABB_MAX_Z]));
                expect(new Set(boxHits).size).toBe(boxHits.length);
                expect(boxHits.sort((a, b) => a - b)).toEqual(spheres.touchingAabb(bounds));
            }
        }
        expect(physicsOf(world).broadphaseRebuilds).toBeLessThan(CHURN_TICKS / 2);
    });

    test("the same spawns, despawns and moves give the same slot pairs in the same order", () => {
        const first = newWorldWithPhysics(), second = newWorldWithPhysics();
        const firstSpheres = new ChurningSpheres(first), secondSpheres = new ChurningSpheres(second);
        const slotPairs = (world: World) => {
            const pairs = physicsOf(world).pairs();
            return Array.from({length: pairs.pairCount}, (_, k) => `${pairs.pairA[k]}<${pairs.pairB[k]}`);
        };
        for (let tick = 0; tick < CHURN_TICKS; tick++) {
            firstSpheres.step();
            secondSpheres.step();
            first.step();
            second.step();
            expect(slotPairs(second)).toEqual(slotPairs(first));
        }
    });

    test("a despawned owner is never returned and its slot goes to the next owner", () => {
        const world = newWorldWithPhysics(), physics = () => physicsOf(world);
        sphereAt(world, 0);
        const doomed = sphereAt(world, 1);
        world.step();
        expect(physics().overlapSphere(2, 0, 0, 0)).toBe(1);
        const doomedSlot = physics().hits[0];
        world.entityManager.destroyEntity(doomed);
        world.step();
        expect(physics().overlapSphere(2, 0, 0, 0)).toBe(0);
        expect(physics().pairs().pairCount).toBe(0);
        const next = sphereAt(world, 20);
        world.step();
        expect(physics().overlapSphere(20, 0, 0, 0)).toBe(1);
        expect(physics().hits[0]).toBe(doomedSlot);
        expect(physics().entityOf(doomedSlot)).toBe(next);
    });

    test("removing the last collider leaves queries and pairs empty", () => {
        const world = newWorldWithPhysics();
        const a = sphereAt(world, 0), b = sphereAt(world, 1);
        world.step();
        expect(physicsOf(world).pairs().pairCount).toBe(1);
        world.entityManager.destroyEntity(a);
        world.entityManager.destroyEntity(b);
        world.step();
        expect(physicsOf(world).overlapSphere(0, 0, 0, RADIUS)).toBe(0);
        expect(physicsOf(world).pairs().pairCount).toBe(0);
    });

    test("pairs come once each, in the same order for the same world operations", () => {
        const first = newWorldWithPhysics(), second = newWorldWithPhysics();
        const firstMovers = new Movers(first), secondMovers = new Movers(second);
        firstMovers.step();
        secondMovers.step();
        first.step();
        second.step();
        const keys = pairKeys(first);
        expect(new Set(keys).size).toBe(keys.length);
        const slotsOf = (world: World) => {
            const pairs = physicsOf(world).pairs();
            return Array.from({length: pairs.pairCount}, (_, k) => `${pairs.pairA[k]}<${pairs.pairB[k]}`);
        };
        expect(slotsOf(second)).toEqual(slotsOf(first));
        expect(keys.length).toBeGreaterThan(0);
    });
});
