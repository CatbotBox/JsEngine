import {describe, expect, test} from "../testing/harness";
import {hitEntities, newWorldWithPhysics, physicsOf} from "../testing/physicsTestRig";
import {Quaternions} from "../math/quaternions";
import {Vec} from "../math/types/vec";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {AABBCollider} from "./aabbCollider";
import {BoxCollider} from "./boxCollider";
import {PhysicsSettings} from "./physicsSettings";
import {SphereCollider} from "./sphereCollider";

const DEEP_Z = 3, QUERY_Z = -7, POINT = 0;
const KEEP_Z = false, IGNORE_Z = true;
const EIGHTH_TURN = Quaternions.qFromAxisAngle(Vec.alloc3(0, 0, 1), Math.PI / 4);
const SMALL_HALVES = Vec.alloc3(0.2, 0.2, 0.2), NO_TURN = Vec.alloc4(0, 0, 0, 1);

describe("PhysicsSettings.ignoreZ", () => {
    test("off by default, and toggling it takes effect on the next step", () => {
        const world = newWorldWithPhysics(), em = world.entityManager;
        const shallow = em.createEntity("shallow", [new LocalPosition(0, 0, 0), new SphereCollider(1)]);
        const deep = em.createEntity("deep", [new LocalPosition(1.5, 0, DEEP_Z), new SphereCollider(1)]);
        const seen = (): unknown[] => {
            world.step();
            const physics = physicsOf(world);
            return [physics.pairs().pairCount, hitEntities(physics, physics.overlapSphere(2, 0, QUERY_Z, POINT)), hitEntities(physics, physics.overlapEntity(shallow))];
        };
        expect(seen()).toEqual([0, [], []]);
        expect(hitEntities(physicsOf(world), physicsOf(world).overlapSphere(2, 0, DEEP_Z, POINT))).toEqual([deep]);
        world.resources.getOrCreate(PhysicsSettings).ignoreZ = IGNORE_Z;
        expect(seen()).toEqual([1, [deep], [deep]]);
        world.resources.getOrCreate(PhysicsSettings).ignoreZ = KEEP_Z;
        expect(seen()).toEqual([0, [], []]);
    });

    test("it pairs an AABB with a turned box at another depth, and AABB and box queries at any depth touch them", () => {
        const world = newWorldWithPhysics(), em = world.entityManager, turn = new LocalRotation();
        world.resources.getOrCreate(PhysicsSettings).ignoreZ = IGNORE_Z;
        turn.xyzw = EIGHTH_TURN;
        const aabb = em.createEntity("aabb", [new LocalPosition(0, 0, 0), new AABBCollider(1, 1, 1)]);
        const box = em.createEntity("box", [new LocalPosition(1.5, 0, DEEP_Z), turn, new BoxCollider(1, 1, 1)]);
        world.step();
        const physics = physicsOf(world);
        expect(physics.pairs().pairCount).toBe(1);
        expect(hitEntities(physics, physics.overlapAABB(-1, -0.5, 10, -0.5, 0.5, 10.1))).toEqual([aabb]);
        expect(hitEntities(physics, physics.overlapBox(Vec.alloc3(2.5, 0, QUERY_Z), SMALL_HALVES, NO_TURN))).toEqual([box]);
    });
});
