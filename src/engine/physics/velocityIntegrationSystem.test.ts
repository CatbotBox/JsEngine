import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {createSystems} from "../core/createSystems";
import type {Entity} from "../core/entity";
import type {System, SystemCtor} from "../core/system";
import {World} from "../core/world";
import {Vec} from "../math/types/vec";
import {AngularVelocity} from "../motion/angularVelocity";
import {MotionStep} from "../motion/motionStep";
import {MotionSystem} from "../motion/motionSystem";
import {Velocity} from "../motion/velocity";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {BodyMotionType} from "./bodyMotionType";
import {PhysicsBody} from "./physicsBody";
import {PhysicsSettings} from "./physicsSettings";
import {PHYSICS_SYSTEMS} from "./physicsSystems";
import {RIGID_BODY_SYSTEMS} from "./rigidBodySystems";

const STEP_MS = 500, STEP_SECONDS = 0.5;
const CLAMPED_STEP_MS = 100, CLAMPED_STEP_SECONDS = 0.1;
const DOWN_UNITS_PER_SECOND_SQUARED = -10;
const NO_GRAVITY = 0, DOUBLE_GRAVITY = 2;
const DAMPING_PER_SECOND = 1, HALVING_DAMPING_PER_SECOND = 2;
const NO_ANGULAR_DAMPING_PER_SECOND = 0;
const FLOAT_DIGITS = 9;
const FALLING_TICKS = 3;
const IGNORE_Z = true;
const NO_MOTION_SYSTEM = null;
const DISABLED = false, ENABLED = true;

class ClampedMotionSystem extends MotionSystem {
    protected override stepMs(): number {
        return Math.min(super.stepMs(), CLAMPED_STEP_MS);
    }
}

function newWorld(motionOrNull: SystemCtor<System> | null = MotionSystem): World {
    const world = new World({platform: new MemoryPlatform()});
    if (motionOrNull !== null) world.getOrCreateSystem(motionOrNull);
    createSystems(world, PHYSICS_SYSTEMS);
    createSystems(world, RIGID_BODY_SYSTEMS);
    return world;
}

function withGravity(world: World, x: number, y: number, z: number): World {
    world.resources.getOrCreate(PhysicsSettings).gravityUnitsPerSecondSquared = Vec.alloc3(x, y, z);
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

function spinningBodyOf(motionType: BodyMotionType, angularDampingPerSecond: number): PhysicsBody {
    const body = new PhysicsBody(motionType);
    body.angularDampingPerSecond = angularDampingPerSecond;
    return body;
}

function bodyOf(motionType: BodyMotionType, gravityFactor: number = 1, linearDampingPerSecond: number = 0): PhysicsBody {
    const body = new PhysicsBody(motionType);
    body.gravityFactor = gravityFactor;
    body.linearDampingPerSecond = linearDampingPerSecond;
    return body;
}

function spawn(world: World, name: string, body: PhysicsBody, velocity: Velocity = velocityOf(0, 0, 0)): Entity {
    return world.entityManager.createEntity(name, [new LocalPosition(), velocity, body]);
}

function velocityAt(world: World, entity: Entity): number[] {
    const velocity = world.entityManager.getComponent<Velocity>(entity, Velocity)!;
    return [velocity.xUnitsPerSecond, velocity.yUnitsPerSecond, velocity.zUnitsPerSecond];
}

function positionAt(world: World, entity: Entity): number[] {
    return Vec.toArray(world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!.xyz);
}

describe("VelocityIntegrationSystem", () => {
    test("gravity adds g * step to a dynamic body's velocity each tick, and physics moves it by that velocity in the same tick", () => {
        const world = withGravity(newWorld(), 0, DOWN_UNITS_PER_SECOND_SQUARED, 0);
        const ball = spawn(world, "ball", bodyOf(BodyMotionType.Dynamic));
        const positions: number[] = [], velocities: number[] = [];
        for (let tick = 0; tick < FALLING_TICKS; tick++) {
            world.step(STEP_MS);
            positions.push(positionAt(world, ball)[1]);
            velocities.push(velocityAt(world, ball)[1]);
        }
        expect(positions).toEqual([-2.5, -7.5, -15]);
        expect(velocities).toEqual([-5, -10, -15]);
    });

    test("without PhysicsSettings gravity is the default 9.81 down", () => {
        const world = newWorld(), ball = spawn(world, "ball", bodyOf(BodyMotionType.Dynamic));
        world.step(STEP_MS);
        expect(world.resources.tryGet(PhysicsSettings)).toBeUndefined();
        expect(velocityAt(world, ball)).toEqual([0, Vec.y(new PhysicsSettings().gravityUnitsPerSecondSquared) * STEP_SECONDS, 0]);
    });

    test("PhysicsSettings gravity applies in any direction", () => {
        const world = withGravity(newWorld(), 3, 0, -4), ball = spawn(world, "ball", bodyOf(BodyMotionType.Dynamic));
        world.step(STEP_MS);
        expect(velocityAt(world, ball)).toEqual([1.5, 0, -2]);
    });

    test("gravityFactor scales gravity per body: 0 floats, 2 falls twice as fast", () => {
        const world = withGravity(newWorld(), 0, DOWN_UNITS_PER_SECOND_SQUARED, 0);
        const floating = spawn(world, "floating", bodyOf(BodyMotionType.Dynamic, NO_GRAVITY));
        const heavy = spawn(world, "heavy", bodyOf(BodyMotionType.Dynamic, DOUBLE_GRAVITY));
        world.step(STEP_MS);
        expect(velocityAt(world, floating)).toEqual([0, 0, 0]);
        expect(velocityAt(world, heavy)).toEqual([0, -10, 0]);
    });

    test("static and kinematic bodies keep their velocity, and position integration still moves the kinematic one", () => {
        const world = withGravity(newWorld(), 0, DOWN_UNITS_PER_SECOND_SQUARED, 0);
        const still = spawn(world, "still", bodyOf(BodyMotionType.Static, 1, DAMPING_PER_SECOND), velocityOf(1, 2, 3));
        const lift = spawn(world, "lift", bodyOf(BodyMotionType.Kinematic, 1, DAMPING_PER_SECOND), velocityOf(0, 2, 0));
        world.step(STEP_MS);
        world.step(STEP_MS);
        expect(velocityAt(world, still)).toEqual([1, 2, 3]);
        expect(velocityAt(world, lift)).toEqual([0, 2, 0]);
        expect(positionAt(world, lift)).toEqual([0, 2, 0]);
    });

    test("linear damping scales velocity by 1 / (1 + step * damping)", () => {
        const world = withGravity(newWorld(), 0, 0, 0);
        const sliding = spawn(world, "sliding", bodyOf(BodyMotionType.Dynamic, 1, DAMPING_PER_SECOND), velocityOf(8, 0, -3));
        world.step(STEP_MS);
        const [x, y, z] = velocityAt(world, sliding);
        expect(x).toBeCloseTo(8 / 1.5, FLOAT_DIGITS);
        expect(y).toBe(0);
        expect(z).toBeCloseTo(-3 / 1.5, FLOAT_DIGITS);
    });

    test("damping applies after gravity", () => {
        const world = withGravity(newWorld(), 0, DOWN_UNITS_PER_SECOND_SQUARED, 0);
        const ball = spawn(world, "ball", bodyOf(BodyMotionType.Dynamic, 1, HALVING_DAMPING_PER_SECOND));
        world.step(STEP_MS);
        expect(velocityAt(world, ball)).toEqual([0, -2.5, 0]);
        world.step(STEP_MS);
        expect(velocityAt(world, ball)).toEqual([0, -3.75, 0]);
    });

    test("under ignoreZ the z velocity gets neither gravity nor damping", () => {
        const world = withGravity(newWorld(), 0, DOWN_UNITS_PER_SECOND_SQUARED, DOWN_UNITS_PER_SECOND_SQUARED);
        world.resources.get(PhysicsSettings).ignoreZ = IGNORE_Z;
        const ball = spawn(world, "ball", bodyOf(BodyMotionType.Dynamic, 1, HALVING_DAMPING_PER_SECOND), velocityOf(4, 0, 6));
        world.step(STEP_MS);
        expect(velocityAt(world, ball)).toEqual([2, -2.5, 6]);
    });

    test("a motion system subclass that clamps its step clamps gravity's step too", () => {
        const world = withGravity(newWorld(ClampedMotionSystem), 0, DOWN_UNITS_PER_SECOND_SQUARED, 0);
        const ball = spawn(world, "ball", bodyOf(BodyMotionType.Dynamic));
        world.step(STEP_MS);
        expect(world.resources.get(MotionStep).stepSeconds).toBe(CLAMPED_STEP_SECONDS);
        expect(velocityAt(world, ball)[1]).toBeCloseTo(DOWN_UNITS_PER_SECOND_SQUARED * CLAMPED_STEP_SECONDS, FLOAT_DIGITS);
    });

    test("a tick where the motion system did not run adds no gravity", () => {
        const world = withGravity(newWorld(), 0, DOWN_UNITS_PER_SECOND_SQUARED, 0);
        const ball = spawn(world, "ball", bodyOf(BodyMotionType.Dynamic));
        world.step(STEP_MS);
        const motion = world.tryGetSystem(MotionSystem)!;
        motion.enabled = DISABLED;
        world.step(STEP_MS);
        expect(velocityAt(world, ball)).toEqual([0, -5, 0]);
        expect(positionAt(world, ball)).toEqual([0, -2.5, 0]);
        motion.enabled = ENABLED;
        world.step(STEP_MS);
        expect(velocityAt(world, ball)).toEqual([0, -10, 0]);
    });

    test("a dynamic body with no motion system throws, naming the body", () => {
        const world = newWorld(NO_MOTION_SYSTEM);
        spawn(world, "lift", bodyOf(BodyMotionType.Kinematic), velocityOf(0, 1, 0));
        world.step(STEP_MS);
        const ball = spawn(world, "ball", bodyOf(BodyMotionType.Dynamic));
        expect(() => world.step(STEP_MS)).toThrow(`dynamic body "ball" (entity ${ball}) has no motion system`);
    });
});

function spawnSpinning(world: World, name: string, body: PhysicsBody, angular: AngularVelocity): Entity {
    return world.entityManager.createEntity(name, [new LocalPosition(), new LocalRotation(), new Velocity(), angular, body]);
}

function angularVelocityAt(world: World, entity: Entity): number[] {
    const angular = world.entityManager.getComponent<AngularVelocity>(entity, AngularVelocity)!;
    return [angular.xRadiansPerSecond, angular.yRadiansPerSecond, angular.zRadiansPerSecond];
}

describe("VelocityIntegrationSystem angular damping", () => {
    test("angular damping scales a dynamic body's angular velocity by 1 / (1 + step * damping)", () => {
        const world = withGravity(newWorld(), 0, 0, 0);
        const top = spawnSpinning(world, "top", spinningBodyOf(BodyMotionType.Dynamic, HALVING_DAMPING_PER_SECOND), angularVelocityOf(4, -6, 8));
        world.step(STEP_MS);
        expect(angularVelocityAt(world, top)).toEqual([2, -3, 4]);
    });

    test("no angular damping leaves angular velocity alone, whatever the linear damping", () => {
        const world = withGravity(newWorld(), 0, 0, 0);
        const body = spinningBodyOf(BodyMotionType.Dynamic, NO_ANGULAR_DAMPING_PER_SECOND);
        body.linearDampingPerSecond = HALVING_DAMPING_PER_SECOND;
        const top = spawnSpinning(world, "top", body, angularVelocityOf(1, 2, 3));
        world.step(STEP_MS);
        expect(angularVelocityAt(world, top)).toEqual([1, 2, 3]);
    });

    test("static and kinematic bodies keep their angular velocity", () => {
        const world = withGravity(newWorld(), 0, 0, 0);
        const still = spawnSpinning(world, "still", spinningBodyOf(BodyMotionType.Static, HALVING_DAMPING_PER_SECOND), angularVelocityOf(1, 2, 3));
        const turntable = spawnSpinning(world, "turntable", spinningBodyOf(BodyMotionType.Kinematic, HALVING_DAMPING_PER_SECOND), angularVelocityOf(0, 2, 0));
        world.step(STEP_MS);
        expect(angularVelocityAt(world, still)).toEqual([1, 2, 3]);
        expect(angularVelocityAt(world, turntable)).toEqual([0, 2, 0]);
    });

    test("under ignoreZ only the z angular velocity is damped", () => {
        const world = withGravity(newWorld(), 0, 0, 0);
        world.resources.get(PhysicsSettings).ignoreZ = IGNORE_Z;
        const top = spawnSpinning(world, "top", spinningBodyOf(BodyMotionType.Dynamic, HALVING_DAMPING_PER_SECOND), angularVelocityOf(4, -6, 8));
        world.step(STEP_MS);
        expect(angularVelocityAt(world, top)).toEqual([4, -6, 4]);
    });
});
