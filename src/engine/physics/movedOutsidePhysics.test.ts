import {describe, expect, test} from "../testing/harness";
import {angularVelocityOf, newWorldWithRigidBodies, positionAt, rotationAt, runTicks, velocityAt, velocityOf} from "../testing/physicsTestRig";
import {ExternallyMoved, MovedOutsidePhysics} from "../motion/externallyMoved";
import {Velocity} from "../motion/velocity";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {AABBCollider} from "./aabbCollider";
import {PhysicsBody} from "./physicsBody";
import {SphereCollider} from "./sphereCollider";

const SETTLE_TICKS = 180;
const IDENTITY_ROTATION = [0, 0, 0, 1];
const RADIUS_UNITS = 0.5;
const DROP_HEIGHT_UNITS = 2;
const FLOOR_HALF_UNITS = 10;
const FLOOR_HALF_THICKNESS_UNITS = 0.5;
const LANDED_TOLERANCE_UNITS = 0.05;
const HOVER_HEIGHT_UNITS = 5;
const DRIFT_UNITS_PER_SECOND = 1;
const SPIN_RADIANS_PER_SECOND = 1;
const LINEAR_DAMPING_PER_SECOND = 1;

describe("MovedOutsidePhysics", () => {
    test("the motion systems never move or turn it, and ExternallyMovedSyncSystem strips ExternallyMoved from a body-less entity but never this tag", () => {
        const world = newWorldWithRigidBodies();
        world.entityManager.createEntity("crate", [new LocalPosition(), velocityOf(DRIFT_UNITS_PER_SECOND, 0, 0), new PhysicsBody()]);
        const ghost = world.entityManager.createEntity("ghost", [
            new LocalPosition(),
            new LocalRotation(),
            velocityOf(DRIFT_UNITS_PER_SECOND, 0, 0),
            angularVelocityOf(0, 0, SPIN_RADIANS_PER_SECOND),
            new ExternallyMoved(),
            new MovedOutsidePhysics(),
        ]);
        runTicks(world, SETTLE_TICKS);
        const entities = world.entityManager;
        expect([entities.hasComponent(ghost, ExternallyMoved), entities.hasComponent(ghost, MovedOutsidePhysics)]).toEqual([false, true]);
        expect([positionAt(world, ghost), rotationAt(world, ghost)]).toEqual([[0, 0, 0], IDENTITY_ROTATION]);
    });

    test("a dynamic body tagged with it gets no gravity, no damping and no integration", () => {
        const world = newWorldWithRigidBodies();
        const body = new PhysicsBody();
        body.linearDampingPerSecond = LINEAR_DAMPING_PER_SECOND;
        const ghost = world.entityManager.createEntity("ghost", [
            new LocalPosition(0, HOVER_HEIGHT_UNITS, 0),
            new SphereCollider(RADIUS_UNITS),
            velocityOf(DRIFT_UNITS_PER_SECOND, 0, 0),
            body,
            new MovedOutsidePhysics(),
        ]);
        runTicks(world, SETTLE_TICKS);
        expect(positionAt(world, ghost)).toEqual([0, HOVER_HEIGHT_UNITS, 0]);
        expect(velocityAt(world, ghost)).toEqual([DRIFT_UNITS_PER_SECOND, 0, 0]);
    });

    test("a falling body lands on a dynamic body tagged with it as on a kinematic one, and never pushes it", () => {
        const world = newWorldWithRigidBodies();
        const floor = world.entityManager.createEntity("floor", [
            new LocalPosition(0, -FLOOR_HALF_THICKNESS_UNITS, 0),
            new AABBCollider(FLOOR_HALF_UNITS, FLOOR_HALF_THICKNESS_UNITS, FLOOR_HALF_UNITS),
            new Velocity(),
            new PhysicsBody(),
            new MovedOutsidePhysics(),
        ]);
        const ball = world.entityManager.createEntity("ball", [new LocalPosition(0, DROP_HEIGHT_UNITS, 0), new SphereCollider(RADIUS_UNITS), new Velocity(), new PhysicsBody()]);
        runTicks(world, SETTLE_TICKS);
        expect(Math.abs(positionAt(world, ball)[1] - RADIUS_UNITS)).toBeLessThan(LANDED_TOLERANCE_UNITS);
        expect(positionAt(world, floor)).toEqual([0, -FLOOR_HALF_THICKNESS_UNITS, 0]);
        expect(velocityAt(world, floor)).toEqual([0, 0, 0]);
    });
});
