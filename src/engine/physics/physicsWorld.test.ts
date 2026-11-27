import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {createSystems} from "../core/createSystems";
import {World} from "../core/world";
import type {Entity} from "../core/entity";
import {Quaternions} from "../math/quaternions";
import {Vec} from "../math/types/vec";
import {LocalPosition} from "../translation/localPosition";
import {LocalToWorld} from "../translation/localToWorld";
import {Parent} from "../translation/parent";
import {BoxCollider} from "./boxCollider";
import {PhysicsBody} from "./physicsBody";
import {PHYSICS_SYSTEMS} from "./physicsSystems";
import {PhysicsWorld} from "./physicsWorld";
import {SphereCollider} from "./sphereCollider";

const Z_AXIS = Vec.alloc3(0, 0, 1);
const TURN_45_RAD = Math.PI / 4;
const UNIT_HALVES = Vec.alloc3(1, 1, 1);

function newWorldWithPhysics(): World {
    const world = new World({platform: new MemoryPlatform()});
    createSystems(world, PHYSICS_SYSTEMS);
    return world;
}

function sphereAt(world: World, x: number, y: number, radius: number): Entity {
    return world.entityManager.createEntity("sphere", [new LocalPosition(x, y, 0), new SphereCollider(radius)]);
}

function hitEntities(physics: PhysicsWorld, count: number): Entity[] {
    return Array.from(physics.hits.subarray(0, count), slot => physics.entityOf(slot));
}

describe("PhysicsWorld", () => {
    test("reads as empty before the physics systems first run", () => {
        const world = newWorldWithPhysics();
        sphereAt(world, 0, 0, 1);
        const physics = world.resources.getOrCreate(PhysicsWorld);
        expect(physics.overlapSphere(0, 0, 0, 1)).toBe(0);
        expect(physics.pairs().pairCount).toBe(0);
    });

    test("sphere, AABB and box queries report the owners they touch", () => {
        const world = newWorldWithPhysics();
        const near = sphereAt(world, 0, 0, 1), far = sphereAt(world, 10, 0, 1);
        world.step();
        const physics = world.resources.get(PhysicsWorld);
        expect(hitEntities(physics, physics.overlapSphere(1.5, 0, 0, 0.5))).toEqual([near]);
        expect(hitEntities(physics, physics.overlapAABB(8.5, -1, -1, 9.5, 1, 1))).toEqual([far]);
        expect(physics.overlapAABB(4, -1, -1, 6, 1, 1)).toBe(0);
    });

    test("a box query turns with its rotation", () => {
        const world = newWorldWithPhysics();
        const sphere = sphereAt(world, 1.3, 1.3, 0.5);
        world.step();
        const physics = world.resources.get(PhysicsWorld);
        const centre = Vec.alloc3(0, 0, 0);
        expect(hitEntities(physics, physics.overlapBox(centre, UNIT_HALVES, Vec.alloc4(0, 0, 0, 1)))).toEqual([sphere]);
        expect(physics.overlapBox(centre, UNIT_HALVES, Quaternions.qFromAxisAngle(Z_AXIS, TURN_45_RAD))).toBe(0);
    });

    test("a query touching several parts of one body reports the body once", () => {
        const world = newWorldWithPhysics(), em = world.entityManager;
        const body = em.createEntity("body", [new LocalPosition(), new LocalToWorld(), new PhysicsBody()]);
        em.createEntity("left", [new LocalPosition(-1, 0, 0), new SphereCollider(1), new Parent(body)]);
        em.createEntity("right", [new LocalPosition(1, 0, 0), new SphereCollider(1), new Parent(body)]);
        world.step();
        const physics = world.resources.get(PhysicsWorld);
        expect(hitEntities(physics, physics.overlapSphere(0, 0, 0, 1))).toEqual([body]);
    });

    test("pairs are computed once per tick and recomputed the next", () => {
        const world = newWorldWithPhysics();
        const mover = sphereAt(world, 0, 0, 1);
        sphereAt(world, 1, 0, 1);
        world.step();
        const physics = world.resources.get(PhysicsWorld);
        const first = physics.pairs();
        expect(physics.pairs()).toBe(first);
        expect(first.pairCount).toBe(1);
        world.entityManager.getComponent<LocalPosition>(mover, LocalPosition)!.x = 20;
        world.step();
        expect(physics.pairs().pairCount).toBe(0);
    });

    test("boxes pair with spheres through the same list", () => {
        const world = newWorldWithPhysics();
        sphereAt(world, 0, 0, 1);
        world.entityManager.createEntity("box", [new LocalPosition(1.5, 0, 0), new BoxCollider(1, 1, 1)]);
        world.step();
        expect(world.resources.get(PhysicsWorld).pairs().pairCount).toBe(1);
    });
});
