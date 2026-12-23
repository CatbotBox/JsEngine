import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {angularVelocityAt, angularVelocityOf, CLAMPED_STEP_MS, ClampedMotionSystem, newWorldWithRigidBodies, positionAt, velocityAt, velocityOf} from "../testing/physicsTestRig";
import {createSystems} from "../core/createSystems";
import type {Entity} from "../core/entity";
import {World} from "../core/world";
import {Vec} from "../math/types/vec";
import {MS_PER_SECOND} from "../math/units";
import {MotionSystem} from "../motion/motionSystem";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {BodyMotionType} from "./bodyMotionType";
import {PhysicsBody} from "./physicsBody";
import {PhysicsSettings} from "./physicsSettings";
import {RIGID_BODY_SYSTEMS} from "./rigidBodySystems";

type Vector = readonly [number, number, number];

interface OneTick {
    readonly name: string;
    readonly gravity?: Vector;
    readonly ignoreZ?: boolean;
    readonly body?: Partial<PhysicsBody>;
    readonly velocity?: Vector;
    readonly spin?: Vector;
    readonly expectedVelocity?: Vector;
    readonly expectedSpin?: Vector;
}

const STEP_MS = 500, STEP_SECONDS = 0.5, FALLING_TICKS = 3;
const NONE: Vector = [0, 0, 0], DOWN: Vector = [0, -10, 0];
const HALVING_DAMPING_PER_SECOND = 2;
const IGNORE_Z = true, KEEP_Z = false;
const DISABLED = false, ENABLED = true;
const DAMPED = {linearDampingPerSecond: HALVING_DAMPING_PER_SECOND, angularDampingPerSecond: HALVING_DAMPING_PER_SECOND};

const ONE_TICK_CASES: readonly OneTick[] = [
    {name: "gravity applies in any direction", gravity: [3, 0, -4], expectedVelocity: [1.5, 0, -2]},
    {name: "gravityFactor 0 floats", gravity: DOWN, body: {gravityFactor: 0}},
    {name: "gravityFactor 2 falls twice as fast", gravity: DOWN, body: {gravityFactor: 2}, expectedVelocity: [0, -10, 0]},
    {name: "damping scales by 1 / (1 + step * damping), after gravity", gravity: DOWN, body: DAMPED, velocity: [8, 0, -4], spin: [4, -6, 8],
        expectedVelocity: [4, -2.5, -2], expectedSpin: [2, -3, 4]},
    {name: "linear damping leaves the angular velocity alone", body: {linearDampingPerSecond: HALVING_DAMPING_PER_SECOND}, spin: [1, 2, 3], expectedSpin: [1, 2, 3]},
    {name: "under ignoreZ z gets neither gravity nor damping, and only the z spin is damped", ignoreZ: IGNORE_Z, gravity: [0, -10, -10], body: DAMPED, velocity: [4, 0, 6], spin: [4, -6, 8],
        expectedVelocity: [2, -2.5, 6], expectedSpin: [4, -6, 4]},
    ...[BodyMotionType.Static, BodyMotionType.Kinematic].map((motionType): OneTick => ({
        name: `a ${BodyMotionType[motionType]} body keeps its velocities`, gravity: DOWN, body: {motionType, ...DAMPED}, velocity: [1, 2, 3], spin: [1, 2, 3], expectedVelocity: [1, 2, 3], expectedSpin: [1, 2, 3],
    })),
];

function spawn(world: World, name: string, velocity: Vector = NONE, spin: Vector = NONE, body: Partial<PhysicsBody> = {}): Entity {
    return world.entityManager.createEntity(name, [new LocalPosition(), new LocalRotation(), velocityOf(...velocity), angularVelocityOf(...spin), Object.assign(new PhysicsBody(), body)]);
}

function worldWithGravity(gravity: Vector, ignoreZ: boolean = KEEP_Z): World {
    return newWorldWithRigidBodies(MotionSystem, settings => {
        settings.gravityUnitsPerSecondSquared = Vec.alloc3(...gravity);
        settings.ignoreZ = ignoreZ;
    });
}

describe("VelocityIntegrationSystem", () => {
    for (const {name, gravity = NONE, ignoreZ, body, velocity, spin, expectedVelocity = NONE, expectedSpin = NONE} of ONE_TICK_CASES) {
        test(`one tick: ${name}`, () => {
            const world = worldWithGravity(gravity, ignoreZ), ball = spawn(world, "ball", velocity, spin, body);
            world.step(STEP_MS);
            expect([velocityAt(world, ball), angularVelocityAt(world, ball)]).toEqual([expectedVelocity, expectedSpin]);
        });
    }

    test("gravity adds g * step to a dynamic body's velocity each tick, and physics moves it by that velocity in the same tick", () => {
        const world = worldWithGravity(DOWN), ball = spawn(world, "ball"), seen: number[][] = [];
        for (let tick = 0; tick < FALLING_TICKS; tick++) {
            world.step(STEP_MS);
            seen.push([velocityAt(world, ball)[1], positionAt(world, ball)[1]]);
        }
        expect(seen).toEqual([[-5, -2.5], [-10, -7.5], [-15, -15]]);
    });

    test("without PhysicsSettings gravity is the default 9.81 down, over the step a motion system subclass clamps", () => {
        const steps = [[MotionSystem, STEP_SECONDS], [ClampedMotionSystem, CLAMPED_STEP_MS / MS_PER_SECOND]] as const;
        for (const [motion, stepSeconds] of steps) {
            const world = newWorldWithRigidBodies(motion), ball = spawn(world, "ball");
            world.step(STEP_MS);
            expect(world.resources.tryGet(PhysicsSettings)).toBeUndefined();
            expect(velocityAt(world, ball)).toEqual([0, Vec.y(new PhysicsSettings().gravityUnitsPerSecondSquared) * stepSeconds, 0]);
        }
    });

    test("a tick where the motion system did not run adds no gravity", () => {
        const world = worldWithGravity(DOWN), ball = spawn(world, "ball"), motion = world.tryGetSystem(MotionSystem)!;
        world.step(STEP_MS);
        motion.enabled = DISABLED;
        world.step(STEP_MS);
        expect([velocityAt(world, ball), positionAt(world, ball)]).toEqual([[0, -5, 0], [0, -2.5, 0]]);
        motion.enabled = ENABLED;
        world.step(STEP_MS);
        expect(velocityAt(world, ball)).toEqual([0, -10, 0]);
    });

    test("without a motion system a kinematic body stays put and a dynamic body throws, naming it", () => {
        const world = new World({platform: new MemoryPlatform()});
        createSystems(world, RIGID_BODY_SYSTEMS);
        const lift = spawn(world, "lift", [0, 1, 0], NONE, {motionType: BodyMotionType.Kinematic});
        world.step(STEP_MS);
        expect(positionAt(world, lift)).toEqual([0, 0, 0]);
        const ball = spawn(world, "ball");
        expect(() => world.step(STEP_MS)).toThrow(`dynamic body "ball" (entity ${ball}) has no motion system`);
    });
});
