import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {createSystems} from "../core/createSystems";
import {World} from "../core/world";
import type {Entity} from "../core/entity";
import {Quaternions} from "../math/quaternions";
import {Vec} from "../math/types/vec";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {AABBCollider} from "./aabbCollider";
import {BoxCollider} from "./boxCollider";
import {PhysicsSettings} from "./physicsSettings";
import {PHYSICS_SYSTEMS} from "./physicsSystems";
import {PhysicsWorld} from "./physicsWorld";
import {SphereCollider} from "./sphereCollider";

const DEEP_Z = 3, QUERY_Z = -7, POINT = 0;
const Z_AXIS = Vec.alloc3(0, 0, 1);
const TURN_45_RAD = Math.PI / 4;
const SMALL_HALVES = Vec.alloc3(0.2, 0.2, 0.2), NO_TURN = Vec.alloc4(0, 0, 0, 1);
const IGNORE_Z = true, KEEP_Z = false;

function newWorldWithPhysics(): World {
    const world = new World({platform: new MemoryPlatform()});
    createSystems(world, PHYSICS_SYSTEMS);
    return world;
}

function withIgnoreZ(world: World, ignoreZ: boolean): World {
    world.resources.getOrCreate(PhysicsSettings).ignoreZ = ignoreZ;
    return world;
}

function spheresAtTwoDepths(world: World): Entity {
    world.entityManager.createEntity("shallow", [new LocalPosition(0, 0, 0), new SphereCollider(1)]);
    return world.entityManager.createEntity("deep", [new LocalPosition(1.5, 0, DEEP_Z), new SphereCollider(1)]);
}

function aabbAndTurnedBoxAtTwoDepths(world: World): readonly [Entity, Entity] {
    const em = world.entityManager, turn = new LocalRotation();
    turn.xyzw = Quaternions.qFromAxisAngle(Z_AXIS, TURN_45_RAD);
    return [
        em.createEntity("aabb", [new LocalPosition(0, 0, 0), new AABBCollider(1, 1, 1)]),
        em.createEntity("box", [new LocalPosition(1.5, 0, DEEP_Z), turn, new BoxCollider(1, 1, 1)]),
    ];
}

function hitEntities(physics: PhysicsWorld, count: number): Entity[] {
    return Array.from(physics.hits.subarray(0, count), slot => physics.entityOf(slot));
}

function physicsAfterStep(world: World): PhysicsWorld {
    world.step();
    return world.resources.get(PhysicsWorld);
}

describe("PhysicsSettings", () => {
    test("without settings, spheres at different depths do not pair and a query only touches its own depth", () => {
        const world = newWorldWithPhysics(), deep = spheresAtTwoDepths(world);
        const physics = physicsAfterStep(world);
        expect(physics.pairs().pairCount).toBe(0);
        expect(physics.overlapSphere(2, 0, 0, POINT)).toBe(0);
        expect(hitEntities(physics, physics.overlapSphere(2, 0, DEEP_Z, POINT))).toEqual([deep]);
    });

    test("ignoreZ pairs spheres at different depths and a sphere query at any depth touches them", () => {
        const world = withIgnoreZ(newWorldWithPhysics(), IGNORE_Z), deep = spheresAtTwoDepths(world);
        const physics = physicsAfterStep(world);
        expect(physics.pairs().pairCount).toBe(1);
        expect(hitEntities(physics, physics.overlapSphere(2, 0, QUERY_Z, POINT))).toEqual([deep]);
    });

    test("ignoreZ pairs an AABB with a turned box at another depth, and AABB and box queries at any depth touch them", () => {
        const plain = newWorldWithPhysics();
        aabbAndTurnedBoxAtTwoDepths(plain);
        const plainPhysics = physicsAfterStep(plain);
        expect(plainPhysics.pairs().pairCount).toBe(0);
        expect(plainPhysics.overlapAABB(-1, -0.5, 10, -0.5, 0.5, 10.1)).toBe(0);

        const flat = withIgnoreZ(newWorldWithPhysics(), IGNORE_Z), [aabb, box] = aabbAndTurnedBoxAtTwoDepths(flat);
        const physics = physicsAfterStep(flat);
        expect(physics.pairs().pairCount).toBe(1);
        expect(hitEntities(physics, physics.overlapAABB(-1, -0.5, 10, -0.5, 0.5, 10.1))).toEqual([aabb]);
        expect(hitEntities(physics, physics.overlapBox(Vec.alloc3(2.5, 0, QUERY_Z), SMALL_HALVES, NO_TURN))).toEqual([box]);
    });

    test("settings with ignoreZ off keep depth, and toggling takes effect on the next step", () => {
        const world = withIgnoreZ(newWorldWithPhysics(), KEEP_Z);
        spheresAtTwoDepths(world);
        expect(physicsAfterStep(world).pairs().pairCount).toBe(0);
        withIgnoreZ(world, IGNORE_Z);
        expect(physicsAfterStep(world).pairs().pairCount).toBe(1);
        withIgnoreZ(world, KEEP_Z);
        expect(physicsAfterStep(world).pairs().pairCount).toBe(0);
    });
});
