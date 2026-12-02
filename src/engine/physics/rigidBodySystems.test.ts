import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {createSystems} from "../core/createSystems";
import {World} from "../core/world";
import {Vec} from "../math/types/vec";
import {MotionSystem} from "../motion/motionSystem";
import {Velocity} from "../motion/velocity";
import {LocalPosition} from "../translation/localPosition";
import {AABBCollider} from "./aabbCollider";
import {BodyMembershipSystem} from "./bodyMembershipSystem";
import {BroadphaseSystem} from "./broadphaseSystem";
import {ColliderGatherSystem} from "./colliderGatherSystem";
import {ContactSolverSystem} from "./contactSolverSystem";
import {PhysicsBody} from "./physicsBody";
import {PhysicsSystemGroup} from "./physicsSystemGroup";
import {PHYSICS_SYSTEMS} from "./physicsSystems";
import {PositionIntegrationSystem} from "./positionIntegrationSystem";
import {RIGID_BODY_SYSTEMS} from "./rigidBodySystems";
import {SphereCollider} from "./sphereCollider";
import {VelocityIntegrationSystem} from "./velocityIntegrationSystem";

const STEP_MS = 100;
const MASSLESS = 0;
const RADIUS_UNITS = 0.5, DROP_HEIGHT_UNITS = 2, FLOOR_HALF_UNITS = 10, FLOOR_HALF_THICKNESS_UNITS = 0.5;
const LANDING_TICKS = 30;
const LANDED_TOLERANCE_UNITS = 0.05;

function newWorldWithRigidBodiesOnly(): World {
    const world = new World({platform: new MemoryPlatform()});
    world.getOrCreateSystem(MotionSystem);
    createSystems(world, RIGID_BODY_SYSTEMS);
    return world;
}

describe("RIGID_BODY_SYSTEMS", () => {
    test("they are not part of PHYSICS_SYSTEMS", () => {
        expect(RIGID_BODY_SYSTEMS.filter(system => PHYSICS_SYSTEMS.includes(system))).toEqual([]);
    });

    test("created without PHYSICS_SYSTEMS they bring the physics group, body membership and the collision pipeline, so body rules still hold", () => {
        const world = newWorldWithRigidBodiesOnly();
        expect(world.tryGetSystem(PhysicsSystemGroup)!.systems.map(system => system.constructor))
            .toEqual([BodyMembershipSystem, ColliderGatherSystem, BroadphaseSystem, VelocityIntegrationSystem, ContactSolverSystem, PositionIntegrationSystem]);
        const body = new PhysicsBody();
        body.mass = MASSLESS;
        const crate = world.entityManager.createEntity("crate", [new LocalPosition(), new Velocity(), body]);
        expect(() => world.step(STEP_MS)).toThrow(`dynamic body "crate" (entity ${crate}) has mass 0`);
    });

    test("created without PHYSICS_SYSTEMS a dynamic body still falls and lands on a collider", () => {
        const world = newWorldWithRigidBodiesOnly();
        world.entityManager.createEntity("floor", [new LocalPosition(0, -FLOOR_HALF_THICKNESS_UNITS, 0), new AABBCollider(FLOOR_HALF_UNITS, FLOOR_HALF_THICKNESS_UNITS, FLOOR_HALF_UNITS)]);
        const ball = world.entityManager.createEntity("ball", [new LocalPosition(0, DROP_HEIGHT_UNITS, 0), new SphereCollider(RADIUS_UNITS), new Velocity(), new PhysicsBody()]);
        const heightOf = () => Vec.y(world.entityManager.getComponent<LocalPosition>(ball, LocalPosition)!.xyz);
        world.step(STEP_MS);
        world.step(STEP_MS);
        expect(heightOf()).toBeLessThan(DROP_HEIGHT_UNITS);
        for (let tick = 0; tick < LANDING_TICKS; tick++) world.step(STEP_MS);
        expect(Math.abs(heightOf() - RADIUS_UNITS)).toBeLessThan(LANDED_TOLERANCE_UNITS);
    });
});
