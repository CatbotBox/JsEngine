import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {createSystems} from "../core/createSystems";
import {World} from "../core/world";
import {Quaternions} from "../math/quaternions";
import {Vec} from "../math/types/vec";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {LocalScale} from "../translation/localScale";
import {LocalToWorld} from "../translation/localToWorld";
import {Parent} from "../translation/parent";
import {AABBCollider} from "./aabbCollider";
import {BoxCollider} from "./boxCollider";
import {PHYSICS_SYSTEMS} from "./physicsSystems";
import {PhysicsWorld} from "./physicsWorld";
import {SphereCollider} from "./sphereCollider";

const Z_AXIS = Vec.alloc3(0, 0, 1);
const QUARTER_TURN_RAD = Math.PI / 2, TURN_45_RAD = Math.PI / 4;
const POINT = 0;
const ENABLED = true, DISABLED = false;

function newWorldWithPhysics(): World {
    const world = new World({platform: new MemoryPlatform()});
    createSystems(world, PHYSICS_SYSTEMS);
    return world;
}

function rotationAboutZ(radians: number): LocalRotation {
    const rotation = new LocalRotation();
    rotation.xyzw = Quaternions.qFromAxisAngle(Z_AXIS, radians);
    return rotation;
}

function hitsAt(world: World, x: number, y: number): number {
    return world.resources.get(PhysicsWorld).overlapSphere(x, y, 0, POINT);
}

describe("ColliderGatherSystem", () => {
    test("a collider on a child of a rotated, scaled parent takes the parent's transform", () => {
        const world = newWorldWithPhysics(), em = world.entityManager;
        const parent = em.createEntity("parent", [new LocalPosition(10, 0, 0), rotationAboutZ(QUARTER_TURN_RAD), new LocalScale(2, 2, 2), new LocalToWorld()]);
        em.createEntity("sphere", [new LocalPosition(1, 0, 0), new SphereCollider(0.5), new Parent(parent)]);
        em.createEntity("box", [new LocalPosition(-3, 0, 0), new BoxCollider(1, 0.25, 0.25), new Parent(parent)]);
        world.step();
        expect(hitsAt(world, 10, 2.95)).toBe(1);
        expect(hitsAt(world, 10, 3.05)).toBe(0);
        expect(hitsAt(world, 12, 0)).toBe(0);
        expect(hitsAt(world, 10, -7.9)).toBe(1);
        expect(hitsAt(world, 10.6, -6)).toBe(0);
    });

    test("an AABB collider scales with the matrix but ignores its rotation", () => {
        const world = newWorldWithPhysics();
        world.entityManager.createEntity("aabb", [new LocalPosition(), rotationAboutZ(TURN_45_RAD), new LocalScale(2, 1, 1), new AABBCollider(1, 1, 1)]);
        world.step();
        expect(hitsAt(world, 1.9, 0.9)).toBe(1);
        expect(hitsAt(world, 0, 1.1)).toBe(0);
    });

    test("disabled colliders are absent until enabled again", () => {
        const world = newWorldWithPhysics(), em = world.entityManager;
        em.createEntity("kept", [new LocalPosition(), new SphereCollider(1)]);
        const toggled = em.createEntity("toggled", [new LocalPosition(5, 0, 0), new SphereCollider(1)]);
        em.setEnabledState(toggled, DISABLED);
        world.step();
        expect(hitsAt(world, 5, 0)).toBe(0);
        em.setEnabledState(toggled, ENABLED);
        world.step();
        expect(hitsAt(world, 5, 0)).toBe(1);
    });
});
