import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {createSystems} from "../core/createSystems";
import {World} from "../core/world";
import type {Entity} from "../core/entity";
import {Mulberry32Random} from "../math/randomSource";
import {LocalPosition} from "../translation/localPosition";
import {PHYSICS_SYSTEMS} from "./physicsSystems";
import {PhysicsWorld} from "./physicsWorld";
import {sphereOverlapsSphere} from "./shapes/sphere";
import {SphereCollider} from "./sphereCollider";

const MOVERS = 150, TICKS = 60, SEED = 99;
const WORLD_UNITS = 40, MIN_RADIUS_UNITS = 0.5, MAX_RADIUS_UNITS = 2, MAX_STEP_UNITS = 0.3;
const RADIUS = 1;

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

    test("a spawn rebuilds the tree, a still world only refits it", () => {
        const world = newWorldWithPhysics();
        sphereAt(world, 0);
        world.step();
        world.step();
        expect(physicsOf(world).broadphaseRebuilds).toBe(1);
        sphereAt(world, 10);
        world.step();
        expect(physicsOf(world).broadphaseRebuilds).toBe(2);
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
