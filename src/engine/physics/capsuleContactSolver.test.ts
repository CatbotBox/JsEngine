import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {createSystems} from "../core/createSystems";
import type {Entity} from "../core/entity";
import {World} from "../core/world";
import {Quaternions} from "../math/quaternions";
import {Vec} from "../math/types/vec";
import {ANGULAR_MOTION_SYSTEMS} from "../motion/angularMotionSystem";
import {AngularVelocity} from "../motion/angularVelocity";
import {MotionSystem} from "../motion/motionSystem";
import {Velocity} from "../motion/velocity";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {LocalToWorld} from "../translation/localToWorld";
import {BodyMotionType} from "./bodyMotionType";
import {BoxCollider} from "./boxCollider";
import {CapsuleCollider} from "./capsuleCollider";
import {CAPSULE_COLLIDER_SYSTEMS} from "./capsuleColliderSystems";
import {ContactSolverSystem} from "./contactSolverSystem";
import {PhysicsBody} from "./physicsBody";
import {PhysicsSettings} from "./physicsSettings";
import {PHYSICS_SYSTEMS} from "./physicsSystems";
import {RIGID_BODY_SYSTEMS} from "./rigidBodySystems";

const TICKS_PER_SECOND = 60;
const STEP_MS = 1000 / TICKS_PER_SECOND;
const SLOP_UNITS = new PhysicsSettings().contactSlopUnits;
const SETTLE_TICKS = 240, TUMBLE_SETTLE_TICKS = 600, STAY_TICKS = 300;
const REST_SPEED_UNITS_PER_SECOND = 1e-5;
const CREEP_UNITS = 1e-6;
const REST_DEPTH_TOLERANCE_UNITS = 1e-4;
const FLAT_TOLERANCE_DEGREES = 3;
const DEGREES_PER_HALF_TURN = 180;
const UNIT_Y = 1;
const RADIUS_UNITS = 0.5, HALF_HEIGHT_UNITS = 1;
const THIN_RADIUS_UNITS = 0.25, LOG_HALF_HEIGHT_UNITS = 2;
const DROP_GAP_UNITS = 0.2, TUMBLE_DROP_Y = 1.5;
const FLOOR_HALF_UNITS = 5, FLOOR_HALF_THICKNESS_UNITS = 0.5;
const TILT_Z_RADIANS = 0.4, TILT_X_RADIANS = 0.3;
const ROLL_DAMPING_PER_SECOND = 3;
const KEEP_Z = false, IGNORE_Z = true;
const SLEEPING_OFF = false;
const TWO_POINTS = 2;
const LOCAL_Y_TO_MINUS_X: readonly number[] = [0.5, -0.5, 0.5, 0.5];
const LOCAL_Y_TO_Z: readonly number[] = [0.5, 0.5, 0.5, 0.5];
const X_AXIS = Vec.alloc3(1, 0, 0), Z_AXIS = Vec.alloc3(0, 0, 1);

class FixedStepMotionSystem extends MotionSystem {
    protected override stepMs(): number {
        return STEP_MS;
    }
}

function newWorld(ignoreZ: boolean): World {
    const world = new World({platform: new MemoryPlatform()});
    world.getOrCreateSystem(FixedStepMotionSystem);
    createSystems(world, ANGULAR_MOTION_SYSTEMS);
    createSystems(world, PHYSICS_SYSTEMS);
    createSystems(world, CAPSULE_COLLIDER_SYSTEMS);
    createSystems(world, RIGID_BODY_SYSTEMS);
    const settings = world.resources.getOrCreate(PhysicsSettings);
    settings.ignoreZ = ignoreZ;
    settings.sleepingEnabled = SLEEPING_OFF;
    return world;
}

function run(world: World, ticks: number): void {
    for (let tick = 0; tick < ticks; tick++) world.step(STEP_MS);
}

function spawnFloor(world: World): Entity {
    return world.entityManager.createEntity("floor", [new LocalPosition(0, -FLOOR_HALF_THICKNESS_UNITS, 0), new LocalToWorld(),
        new BoxCollider(FLOOR_HALF_UNITS, FLOOR_HALF_THICKNESS_UNITS, FLOOR_HALF_UNITS), new PhysicsBody(BodyMotionType.Static)]);
}

function spawnCapsule(world: World, name: string, y: number, rotation: readonly number[], radius: number = RADIUS_UNITS): Entity {
    return world.entityManager.createEntity(name, [new LocalPosition(0, y, 0), new LocalRotation(rotation[0], rotation[1], rotation[2], rotation[3]), new LocalToWorld(),
        new CapsuleCollider(radius, HALF_HEIGHT_UNITS), new Velocity(), new AngularVelocity(), new PhysicsBody()]);
}

function positionAt(world: World, entity: Entity): number[] {
    return Vec.toArray(world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!.xyz);
}

function rotationAt(world: World, entity: Entity): number[] {
    return Vec.toArray(world.entityManager.getComponent<LocalRotation>(entity, LocalRotation)!.xyzw);
}

function speedOf(world: World, entity: Entity): number {
    const velocity = world.entityManager.getComponent<Velocity>(entity, Velocity)!;
    return Math.hypot(velocity.xUnitsPerSecond, velocity.yUnitsPerSecond, velocity.zUnitsPerSecond);
}

function spinOf(world: World, entity: Entity): number {
    const angular = world.entityManager.getComponent<AngularVelocity>(entity, AngularVelocity)!;
    return Math.hypot(angular.xRadiansPerSecond, angular.yRadiansPerSecond, angular.zRadiansPerSecond);
}

function axisTiltDegrees([x, , z]: readonly number[]): number {
    const upward = 1 - 2 * (x * x + z * z);
    return Math.asin(Math.min(UNIT_Y, Math.abs(upward))) * DEGREES_PER_HALF_TURN / Math.PI;
}

function contactPoints(world: World): number {
    return world.tryGetSystem(ContactSolverSystem)!.solver.contacts.manifolds.pointTotal;
}

function expectStaysAtRest(world: World, entity: Entity): void {
    expect([speedOf(world, entity) < REST_SPEED_UNITS_PER_SECOND, spinOf(world, entity) < REST_SPEED_UNITS_PER_SECOND]).toEqual([true, true]);
    const settled = positionAt(world, entity), turned = rotationAt(world, entity);
    let fastest = 0, fastestSpin = 0;
    for (let tick = 0; tick < STAY_TICKS; tick++) {
        world.step(STEP_MS);
        fastest = Math.max(fastest, speedOf(world, entity));
        fastestSpin = Math.max(fastestSpin, spinOf(world, entity));
    }
    expect([fastest < REST_SPEED_UNITS_PER_SECOND, fastestSpin < REST_SPEED_UNITS_PER_SECOND]).toEqual([true, true]);
    positionAt(world, entity).forEach((value, k) => expect(Math.abs(value - settled[k])).toBeLessThan(CREEP_UNITS));
    rotationAt(world, entity).forEach((value, k) => expect(Math.abs(value - turned[k])).toBeLessThan(CREEP_UNITS));
}

describe("capsules in the contact solver", () => {
    for (const ignoreZ of [KEEP_Z, IGNORE_Z]) {
        const plane = ignoreZ ? " ignoring z" : "";

        test(`a capsule dropped flat onto a static box rests inside the slop on two points, without spin or drift${plane}`, () => {
            const world = newWorld(ignoreZ);
            spawnFloor(world);
            const capsule = spawnCapsule(world, "capsule", RADIUS_UNITS + DROP_GAP_UNITS, LOCAL_Y_TO_MINUS_X);
            run(world, SETTLE_TICKS);
            expect(Math.abs(positionAt(world, capsule)[1] - (RADIUS_UNITS - SLOP_UNITS))).toBeLessThan(REST_DEPTH_TOLERANCE_UNITS);
            expect(contactPoints(world)).toBe(TWO_POINTS);
            expectStaysAtRest(world, capsule);
        });

        test(`a tilted capsule with angular damping tumbles down and settles flat on the box${plane}`, () => {
            const world = newWorld(ignoreZ);
            spawnFloor(world);
            let tilt = Quaternions.qMul(Quaternions.qFromAxisAngle(Z_AXIS, TILT_Z_RADIANS), Vec.alloc4(...LOCAL_Y_TO_MINUS_X));
            if (!ignoreZ) tilt = Quaternions.qMul(Quaternions.qFromAxisAngle(X_AXIS, TILT_X_RADIANS), tilt);
            const capsule = spawnCapsule(world, "capsule", TUMBLE_DROP_Y, Vec.toArray(tilt));
            world.entityManager.getComponent<PhysicsBody>(capsule, PhysicsBody)!.angularDampingPerSecond = ROLL_DAMPING_PER_SECOND;
            expect(axisTiltDegrees(rotationAt(world, capsule))).toBeGreaterThan(FLAT_TOLERANCE_DEGREES);
            run(world, TUMBLE_SETTLE_TICKS);
            expect(axisTiltDegrees(rotationAt(world, capsule))).toBeLessThan(FLAT_TOLERANCE_DEGREES);
            expect([speedOf(world, capsule) < REST_SPEED_UNITS_PER_SECOND, spinOf(world, capsule) < REST_SPEED_UNITS_PER_SECOND]).toEqual([true, true]);
            expect(positionAt(world, capsule)[1]).toBeLessThan(RADIUS_UNITS + DROP_GAP_UNITS);
        });
    }

    test("a thin capsule lying across a static log rests on it without rolling off", () => {
        const world = newWorld(KEEP_Z);
        world.entityManager.createEntity("log", [new LocalPosition(), new LocalRotation(...LOCAL_Y_TO_MINUS_X), new LocalToWorld(),
            new CapsuleCollider(RADIUS_UNITS, LOG_HALF_HEIGHT_UNITS), new PhysicsBody(BodyMotionType.Static)]);
        const across = spawnCapsule(world, "across", RADIUS_UNITS + THIN_RADIUS_UNITS + DROP_GAP_UNITS, LOCAL_Y_TO_Z, THIN_RADIUS_UNITS);
        run(world, SETTLE_TICKS);
        expect(Math.abs(positionAt(world, across)[1] - (RADIUS_UNITS + THIN_RADIUS_UNITS - SLOP_UNITS))).toBeLessThan(REST_DEPTH_TOLERANCE_UNITS);
        expectStaysAtRest(world, across);
    });

    test("ignoring z, a stadium stacked on a static stadium rests on two points", () => {
        const world = newWorld(IGNORE_Z);
        world.entityManager.createEntity("log", [new LocalPosition(), new LocalRotation(...LOCAL_Y_TO_MINUS_X), new LocalToWorld(),
            new CapsuleCollider(RADIUS_UNITS, LOG_HALF_HEIGHT_UNITS), new PhysicsBody(BodyMotionType.Static)]);
        const stacked = spawnCapsule(world, "stacked", RADIUS_UNITS + THIN_RADIUS_UNITS + DROP_GAP_UNITS, LOCAL_Y_TO_MINUS_X, THIN_RADIUS_UNITS);
        run(world, SETTLE_TICKS);
        expect(Math.abs(positionAt(world, stacked)[1] - (RADIUS_UNITS + THIN_RADIUS_UNITS - SLOP_UNITS))).toBeLessThan(REST_DEPTH_TOLERANCE_UNITS);
        expect(contactPoints(world)).toBe(TWO_POINTS);
        expectStaysAtRest(world, stacked);
    });
});
