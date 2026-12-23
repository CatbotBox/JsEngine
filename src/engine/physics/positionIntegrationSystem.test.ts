import {describe, expect, test} from "../testing/harness";
import {expectClose} from "../testing/physicsShapeChecks";
import {angularVelocityOf, newWorldWithRigidBodies, positionAt, rotationAt, velocityOf, worldPositionAt} from "../testing/physicsTestRig";
import {World} from "../core/world";
import {Quaternions} from "../math/quaternions";
import {Vec} from "../math/types/vec";
import {MotionStep} from "../motion/motionStep";
import {MotionSystem} from "../motion/motionSystem";
import {Velocity} from "../motion/velocity";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {LocalToWorld} from "../translation/localToWorld";
import {Parent} from "../translation/parent";
import {BodyMotionType} from "./bodyMotionType";
import {PhysicsBody} from "./physicsBody";

const HALF_SECOND_MS = 500, HALF_SECOND = 0.5;
const F32_DIGITS = 6;
const IGNORE_Z = true;
const QUARTER_TURN_RADIANS = Math.PI / 2;
const Z_AXIS = Vec.alloc3(0, 0, 1);

function newWorld(): World {
    return newWorldWithRigidBodies(MotionSystem, settings => {
        settings.gravityUnitsPerSecondSquared = Vec.alloc3(0, 0, 0);
        settings.ignoreZ = IGNORE_Z;
    });
}

describe("PositionIntegrationSystem", () => {
    test("bodies that are the only Velocity entities still get a MotionStep and move by it, along z too under ignoreZ", () => {
        const world = newWorld();
        const ball = world.entityManager.createEntity("ball", [new LocalPosition(), velocityOf(2, -4, 6), new PhysicsBody()]);
        world.step(HALF_SECOND_MS);
        const step = world.resources.get(MotionStep);
        expect([step.stepSeconds, step.tick]).toEqual([HALF_SECOND, world.time.tickCount]);
        expect(positionAt(world, ball)).toEqual([1, -2, 3]);
    });

    test("a static body with velocities neither moves nor turns", () => {
        const world = newWorld();
        const wall = world.entityManager.createEntity("wall", [new LocalPosition(1, 2, 3), new LocalRotation(), velocityOf(1, 1, 1), angularVelocityOf(0, 0, 1), new PhysicsBody(BodyMotionType.Static)]);
        world.step(HALF_SECOND_MS);
        world.step(HALF_SECOND_MS);
        expect([positionAt(world, wall), rotationAt(world, wall)]).toEqual([[1, 2, 3], [0, 0, 0, 1]]);
    });

    test("a body is turned exactly once per tick, by the step AngularMotionSystem gives an entity without a body", () => {
        const world = newWorld();
        const top = world.entityManager.createEntity("top", [new LocalRotation(), angularVelocityOf(0.3, -0.2, 1)]);
        const box = world.entityManager.createEntity("box", [new LocalPosition(), new LocalRotation(), new Velocity(), angularVelocityOf(0.3, -0.2, 1), new PhysicsBody()]);
        const turntable = world.entityManager.createEntity("turntable", [new LocalRotation(), angularVelocityOf(0.3, -0.2, 1), new PhysicsBody(BodyMotionType.Kinematic)]);
        world.step(HALF_SECOND_MS);
        expect(rotationAt(world, top)).not.toEqual([0, 0, 0, 1]);
        expect(rotationAt(world, box)).toEqual(rotationAt(world, top));
        expect(rotationAt(world, turntable)).toEqual(rotationAt(world, top));
    });

    test("a kinematic body moves by its velocity in its parent's space, and its LocalToWorld follows in the same tick", () => {
        const world = newWorld();
        const turned = Vec.toArray(Quaternions.qFromAxisAngle(Z_AXIS, QUARTER_TURN_RADIANS));
        const pivot = world.entityManager.createEntity("pivot", [new LocalPosition(), new LocalRotation(turned[0], turned[1], turned[2], turned[3]), new LocalToWorld()]);
        const lift = world.entityManager.createEntity("lift", [new LocalPosition(), new LocalToWorld(), velocityOf(2, 0, 0), new PhysicsBody(BodyMotionType.Kinematic), new Parent(pivot)]);
        world.step(HALF_SECOND_MS);
        expect(positionAt(world, lift)).toEqual([1, 0, 0]);
        expectClose(worldPositionAt(world, lift), [0, 1, 0], F32_DIGITS);
    });

});
