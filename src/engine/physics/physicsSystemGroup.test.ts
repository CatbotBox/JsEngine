import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {newWorldWithPhysics, newWorldWithRigidBodies, physicsOf, positionAt, runTicks} from "../testing/physicsTestRig";
import {createSystems} from "../core/createSystems";
import type {System, SystemCtor} from "../core/system";
import {World} from "../core/world";
import {Velocity} from "../motion/velocity";
import {RenderingSystemGroup} from "../rendering/renderingSystemGroup";
import {LocalPosition} from "../translation/localPosition";
import {LocalToWorldSystem} from "../translation/localToWorldSystem";
import {TranslationSystemGroup} from "../translation/translationSystemGroup";
import {BodyMembershipSystem} from "./bodyMembershipSystem";
import {BodyMotionType} from "./bodyMotionType";
import {BroadphaseSystem} from "./broadphaseSystem";
import {CapsuleColliderGatherSystem} from "./capsuleColliderGatherSystem";
import {CAPSULE_COLLIDER_SYSTEMS} from "./capsuleColliderSystems";
import {ColliderGatherSystem} from "./colliderGatherSystem";
import {ColliderOwners} from "./colliderOwners";
import {ContactSolverSystem} from "./contactSolverSystem";
import {PhysicsBody} from "./physicsBody";
import {PhysicsSystemGroup} from "./physicsSystemGroup";
import {PHYSICS_SYSTEMS} from "./physicsSystems";
import {PhysicsWorld} from "./physicsWorld";
import {PositionIntegrationSystem} from "./positionIntegrationSystem";
import {RIGID_BODY_SYSTEMS} from "./rigidBodySystems";
import {SphereCollider} from "./sphereCollider";
import {VelocityIntegrationSystem} from "./velocityIntegrationSystem";

const EVERYWHERE_UNITS = 1e6;
const TWO_TICKS = 2;

const PIPELINES: readonly (readonly [string, readonly (typeof PHYSICS_SYSTEMS)[], readonly SystemCtor<System>[]])[] = [
    ["PHYSICS_SYSTEMS", [PHYSICS_SYSTEMS], [BodyMembershipSystem, ColliderGatherSystem, BroadphaseSystem]],
    ["CAPSULE_COLLIDER_SYSTEMS alone", [CAPSULE_COLLIDER_SYSTEMS], [BodyMembershipSystem, ColliderGatherSystem, CapsuleColliderGatherSystem, BroadphaseSystem]],
    ["RIGID_BODY_SYSTEMS alone", [RIGID_BODY_SYSTEMS],
        [BodyMembershipSystem, ColliderGatherSystem, BroadphaseSystem, VelocityIntegrationSystem, ContactSolverSystem, PositionIntegrationSystem]],
    ["all three", [RIGID_BODY_SYSTEMS, PHYSICS_SYSTEMS, CAPSULE_COLLIDER_SYSTEMS],
        [BodyMembershipSystem, ColliderGatherSystem, CapsuleColliderGatherSystem, BroadphaseSystem, VelocityIntegrationSystem, ContactSolverSystem, PositionIntegrationSystem]],
];

function groupRuns(world: World): boolean {
    return world.tryGetSystem(PhysicsSystemGroup)!.requirementsMet;
}

describe("PhysicsSystemGroup", () => {
    for (const [name, lists, pipeline] of PIPELINES) {
        test(`${name}: the group runs its pipeline in order`, () => {
            const world = new World({platform: new MemoryPlatform()});
            for (const list of lists) createSystems(world, list);
            expect(world.tryGetSystem(PhysicsSystemGroup)!.systems.map(system => system.constructor)).toEqual([...pipeline]);
        });
    }

    test("it sits in the root group, after translation and before rendering, and brings LocalToWorldSystem", () => {
        const world = newWorldWithPhysics(), group = world.tryGetSystem(PhysicsSystemGroup)!, root = world.rootSystemGroup!.systems;
        expect(root.includes(group)).toBe(true);
        expect(root.indexOf(group)).toBeGreaterThan(root.indexOf(world.getOrCreateSystem(TranslationSystemGroup)));
        expect(root.indexOf(group)).toBeLessThan(root.indexOf(world.getOrCreateSystem(RenderingSystemGroup)));
        expect(world.tryGetSystem(LocalToWorldSystem)).toBeDefined();
    });

    test("a world without PHYSICS_SYSTEMS has no physics, and one without colliders or bodies never runs it", () => {
        const plain = new World({platform: new MemoryPlatform()}), idle = newWorldWithRigidBodies();
        plain.step();
        idle.step();
        expect(PHYSICS_SYSTEMS.some(system => plain.hasSystem(system))).toBe(false);
        expect(groupRuns(idle)).toBe(false);
        expect([idle.resources.tryGet(PhysicsWorld), idle.resources.tryGet(ColliderOwners)]).toEqual([undefined, undefined]);
    });

    test("the first collider or body starts it, on an empty snapshot for a body alone, and the last one stops it", () => {
        for (const component of [new SphereCollider(), new PhysicsBody(BodyMotionType.Static)]) {
            const world = newWorldWithRigidBodies(), entity = world.entityManager.createEntity("only", [new LocalPosition(), component]);
            world.step();
            expect([groupRuns(world), physicsOf(world).isCurrent()]).toEqual([true, true]);
            expect(physicsOf(world).overlapSphere(0, 0, 0, EVERYWHERE_UNITS)).toBe(component instanceof SphereCollider ? 1 : 0);
            world.entityManager.destroyEntity(entity);
            expect(groupRuns(world)).toBe(false);
        }
    });

    test("a dynamic body with no collider falls", () => {
        const world = newWorldWithRigidBodies(), body = world.entityManager.createEntity("falling", [new LocalPosition(), new Velocity(), new PhysicsBody()]);
        runTicks(world, TWO_TICKS);
        expect(positionAt(world, body)[1]).toBeLessThan(0);
    });
});
