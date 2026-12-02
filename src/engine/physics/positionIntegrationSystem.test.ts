import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {createSystems} from "../core/createSystems";
import type {Component} from "../core/component";
import type {Entity} from "../core/entity";
import type {System, SystemCtor} from "../core/system";
import {World} from "../core/world";
import {Quaternions} from "../math/quaternions";
import {Vec} from "../math/types/vec";
import {ANGULAR_MOTION_SYSTEMS} from "../motion/angularMotionSystem";
import {AngularVelocity} from "../motion/angularVelocity";
import {MotionStep} from "../motion/motionStep";
import {MotionSystem} from "../motion/motionSystem";
import {Velocity} from "../motion/velocity";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {LocalToWorld} from "../translation/localToWorld";
import {Parent} from "../translation/parent";
import {BodyMotionType} from "./bodyMotionType";
import {PhysicsBody} from "./physicsBody";
import {PhysicsSettings} from "./physicsSettings";
import {PHYSICS_SYSTEMS} from "./physicsSystems";
import {PositionIntegrationSystem} from "./positionIntegrationSystem";
import {RIGID_BODY_SYSTEMS} from "./rigidBodySystems";
import {MS_PER_SECOND} from "../math/units";

const HALF_SECOND_MS = 500, HALF_SECOND = 0.5;
const CLAMPED_STEP_MS = 100;
const F32_DIGITS = 6;
const IGNORE_Z = true;
const QUARTER_TURN_RADIANS = Math.PI / 2;
const Z_AXIS = Vec.alloc3(0, 0, 1);

class ClampedMotionSystem extends MotionSystem {
    protected override stepMs(): number {
        return Math.min(super.stepMs(), CLAMPED_STEP_MS);
    }
}

function newWorld(motion: SystemCtor<System> = MotionSystem): World {
    const world = new World({platform: new MemoryPlatform()});
    world.getOrCreateSystem(motion);
    createSystems(world, ANGULAR_MOTION_SYSTEMS);
    createSystems(world, PHYSICS_SYSTEMS);
    createSystems(world, RIGID_BODY_SYSTEMS);
    world.resources.getOrCreate(PhysicsSettings).gravityUnitsPerSecondSquared = Vec.alloc3(0, 0, 0);
    return world;
}

function velocityOf(x: number, y: number, z: number): Velocity {
    const velocity = new Velocity();
    velocity.xUnitsPerSecond = x;
    velocity.yUnitsPerSecond = y;
    velocity.zUnitsPerSecond = z;
    return velocity;
}

function angularVelocityOf(x: number, y: number, z: number): AngularVelocity {
    const angular = new AngularVelocity();
    angular.xRadiansPerSecond = x;
    angular.yRadiansPerSecond = y;
    angular.zRadiansPerSecond = z;
    return angular;
}

function spawn(world: World, name: string, components: Component[]): Entity {
    return world.entityManager.createEntity(name, components);
}

function positionAt(world: World, entity: Entity): number[] {
    return Vec.toArray(world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!.xyz);
}

function rotationAt(world: World, entity: Entity): number[] {
    return Vec.toArray(world.entityManager.getComponent<LocalRotation>(entity, LocalRotation)!.xyzw);
}

function worldPositionAt(world: World, entity: Entity): number[] {
    return Vec.toArray(world.entityManager.getComponent<LocalToWorld>(entity, LocalToWorld)!.position);
}

function expectCloseTo(actual: readonly number[], expected: readonly number[]): void {
    expect(actual.length).toBe(expected.length);
    actual.forEach((value, index) => expect(value).toBeCloseTo(expected[index], F32_DIGITS));
}

describe("PositionIntegrationSystem", () => {
    test("bodies that are the only Velocity entities still get a MotionStep and move by it", () => {
        const world = newWorld();
        const ball = spawn(world, "ball", [new LocalPosition(), velocityOf(2, -4, 6), new PhysicsBody()]);
        world.step(HALF_SECOND_MS);
        const step = world.resources.get(MotionStep);
        expect([step.stepSeconds, step.tick]).toEqual([HALF_SECOND, world.time.tickCount]);
        expect(positionAt(world, ball)).toEqual([1, -2, 3]);
    });

    test("a MotionSystem subclass's stepMs() sets the step bodies move by", () => {
        const world = newWorld(ClampedMotionSystem);
        const ball = spawn(world, "ball", [new LocalPosition(), velocityOf(10, 0, 0), new PhysicsBody()]);
        world.step(HALF_SECOND_MS);
        expectCloseTo(positionAt(world, ball), [10 * CLAMPED_STEP_MS / MS_PER_SECOND, 0, 0]);
    });

    test("a static body with velocities neither moves nor turns", () => {
        const world = newWorld();
        const wall = spawn(world, "wall", [new LocalPosition(1, 2, 3), new LocalRotation(), velocityOf(1, 1, 1), angularVelocityOf(0, 0, 1), new PhysicsBody(BodyMotionType.Static)]);
        world.step(HALF_SECOND_MS);
        world.step(HALF_SECOND_MS);
        expect([positionAt(world, wall), rotationAt(world, wall)]).toEqual([[1, 2, 3], [0, 0, 0, 1]]);
    });

    test("a body is turned exactly once per tick, by the step AngularMotionSystem gives an entity without a body", () => {
        const world = newWorld();
        const top = spawn(world, "top", [new LocalRotation(), angularVelocityOf(0.3, -0.2, 1)]);
        const box = spawn(world, "box", [new LocalPosition(), new LocalRotation(), new Velocity(), angularVelocityOf(0.3, -0.2, 1), new PhysicsBody()]);
        const turntable = spawn(world, "turntable", [new LocalRotation(), angularVelocityOf(0.3, -0.2, 1), new PhysicsBody(BodyMotionType.Kinematic)]);
        world.step(HALF_SECOND_MS);
        expect(rotationAt(world, top)).not.toEqual([0, 0, 0, 1]);
        expect(rotationAt(world, box)).toEqual(rotationAt(world, top));
        expect(rotationAt(world, turntable)).toEqual(rotationAt(world, top));
    });

    test("a kinematic body moves by its velocity in its parent's space, and its LocalToWorld follows in the same tick", () => {
        const world = newWorld();
        const turned = Vec.toArray(Quaternions.qFromAxisAngle(Z_AXIS, QUARTER_TURN_RADIANS));
        const pivot = spawn(world, "pivot", [new LocalPosition(), new LocalRotation(turned[0], turned[1], turned[2], turned[3]), new LocalToWorld()]);
        const lift = spawn(world, "lift", [new LocalPosition(), new LocalToWorld(), velocityOf(2, 0, 0), new PhysicsBody(BodyMotionType.Kinematic), new Parent(pivot)]);
        world.step(HALF_SECOND_MS);
        expect(positionAt(world, lift)).toEqual([1, 0, 0]);
        expectCloseTo(worldPositionAt(world, lift), [0, 1, 0]);
    });

    test("under ignoreZ a body's z still moves by its z velocity", () => {
        const world = newWorld();
        world.resources.get(PhysicsSettings).ignoreZ = IGNORE_Z;
        const ball = spawn(world, "ball", [new LocalPosition(), velocityOf(0, 0, 4), new PhysicsBody()]);
        world.step(HALF_SECOND_MS);
        expect(positionAt(world, ball)).toEqual([0, 0, 2]);
    });

    test("without a motion step a kinematic body stays put and a dynamic body throws, naming it", () => {
        const world = new World({platform: new MemoryPlatform()});
        world.getOrCreateSystem(PositionIntegrationSystem);
        const lift = spawn(world, "lift", [new LocalPosition(), velocityOf(0, 1, 0), new PhysicsBody(BodyMotionType.Kinematic)]);
        world.step(HALF_SECOND_MS);
        expect(positionAt(world, lift)).toEqual([0, 0, 0]);
        const ball = spawn(world, "ball", [new LocalPosition(), velocityOf(0, 1, 0), new PhysicsBody()]);
        expect(() => world.step(HALF_SECOND_MS)).toThrow(`dynamic body "ball" (entity ${ball}) has no motion system`);
    });
});
