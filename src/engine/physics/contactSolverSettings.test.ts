import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {createSystems} from "../core/createSystems";
import type {Entity} from "../core/entity";
import {World} from "../core/world";
import {Vec} from "../math/types/vec";
import {ANGULAR_MOTION_SYSTEMS} from "../motion/angularMotionSystem";
import {AngularVelocity} from "../motion/angularVelocity";
import {MotionSystem} from "../motion/motionSystem";
import {Velocity} from "../motion/velocity";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {LocalToWorld} from "../translation/localToWorld";
import {AABBCollider} from "./aabbCollider";
import {BoxCollider} from "./boxCollider";
import {PhysicsBody} from "./physicsBody";
import {PhysicsSettings} from "./physicsSettings";
import {PHYSICS_SYSTEMS} from "./physicsSystems";
import {RIGID_BODY_SYSTEMS} from "./rigidBodySystems";

const TICKS_PER_SECOND = 60;
const STEP_MS = 1000 / TICKS_PER_SECOND;
const STEP_SECONDS = 1 / TICKS_PER_SECOND;
const DEFAULTS = new PhysicsSettings();
const SLOP_UNITS = DEFAULTS.contactSlopUnits;
const GRAVITY_UNITS_PER_SECOND_SQUARED = -Vec.y(DEFAULTS.gravityUnitsPerSecondSquared);
const HALF_UNIT = 0.5, FLOOR_HALF_UNITS = 50;
const FALL_START_Y = 5;
const ONE_TICK = 1;
const ONE_SUBSTEP = 1;
const SOFT_HERTZ = 10, CAPPED_HERTZ = 1000;
const STATIC_CONTACT_HERTZ_FACTOR = 2;
const QUARTER = 0.25;
const SETTLE_TICKS = 240;
const DEEP_OVERLAP_UNITS = 0.1;
const LIGHT_DAMPING_RATIO = 1;
const PUSH_OUT_TICKS = 3;
const POSITION_DIGITS = 6, DEPTH_DIGITS = 9;
const DEPTH_TOLERANCE_UNITS = 1e-6;
const SLEEPING_OFF = false;

class FixedStepMotionSystem extends MotionSystem {
    protected override stepMs(): number {
        return STEP_MS;
    }
}

function newWorld(configure: (settings: PhysicsSettings) => void = () => undefined): World {
    const world = new World({platform: new MemoryPlatform()});
    world.getOrCreateSystem(FixedStepMotionSystem);
    createSystems(world, ANGULAR_MOTION_SYSTEMS);
    createSystems(world, PHYSICS_SYSTEMS);
    createSystems(world, RIGID_BODY_SYSTEMS);
    const settings = world.resources.getOrCreate(PhysicsSettings);
    settings.sleepingEnabled = SLEEPING_OFF;
    configure(settings);
    return world;
}

function spawnFloor(world: World): void {
    world.entityManager.createEntity("floor", [new LocalPosition(0, -HALF_UNIT, 0), new AABBCollider(FLOOR_HALF_UNITS, HALF_UNIT, FLOOR_HALF_UNITS)]);
}

function spawnBox(world: World, y: number): Entity {
    return world.entityManager.createEntity("crate", [new LocalPosition(0, y, 0), new LocalRotation(), new LocalToWorld(),
        new BoxCollider(HALF_UNIT, HALF_UNIT, HALF_UNIT), new Velocity(), new AngularVelocity(), new PhysicsBody()]);
}

function heightOf(world: World, entity: Entity): number {
    return Vec.y(world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!.xyz);
}

function run(world: World, ticks: number): void {
    for (let tick = 0; tick < ticks; tick++) world.step(STEP_MS);
}

function oneTickFallUnits(substeps: number): number {
    return GRAVITY_UNITS_PER_SECOND_SQUARED * STEP_SECONDS * STEP_SECONDS * (substeps + 1) / (2 * substeps);
}

function restingDepthPastSlop(hertz: number): number {
    const omega = 2 * Math.PI * STATIC_CONTACT_HERTZ_FACTOR * hertz;
    return GRAVITY_UNITS_PER_SECOND_SQUARED / (omega * omega);
}

function settledBottom(configure: (settings: PhysicsSettings) => void): number {
    const world = newWorld(configure);
    spawnFloor(world);
    const crate = spawnBox(world, HALF_UNIT - SLOP_UNITS);
    run(world, SETTLE_TICKS);
    return heightOf(world, crate) - HALF_UNIT;
}

function heightAfterPushOut(dampingRatio: number): number {
    const world = newWorld(settings => settings.contactDampingRatio = dampingRatio);
    spawnFloor(world);
    const crate = spawnBox(world, HALF_UNIT - DEEP_OVERLAP_UNITS);
    run(world, PUSH_OUT_TICKS);
    return heightOf(world, crate);
}

describe("contact solver settings", () => {
    test("solverSubsteps splits a tick: a falling box with a collider moves by the mean of its substep velocities", () => {
        for (const substeps of [ONE_SUBSTEP, DEFAULTS.solverSubsteps]) {
            const world = newWorld(settings => settings.solverSubsteps = substeps);
            const crate = spawnBox(world, FALL_START_Y);
            run(world, ONE_TICK);
            expect(heightOf(world, crate)).toBeCloseTo(FALL_START_Y - oneTickFallUnits(substeps), POSITION_DIGITS);
            expect(world.entityManager.getComponent<Velocity>(crate, Velocity)!.yUnitsPerSecond).toBeCloseTo(-GRAVITY_UNITS_PER_SECOND_SQUARED * STEP_SECONDS, POSITION_DIGITS);
        }
    });

    test("contactHertz sets how far a resting box sinks past the slop: g / (2 pi f)^2 at twice the hertz against a static floor", () => {
        for (const hertz of [SOFT_HERTZ, DEFAULTS.contactHertz]) {
            const bottom = settledBottom(settings => settings.contactHertz = hertz);
            expect(Math.abs(bottom + SLOP_UNITS + restingDepthPastSlop(hertz))).toBeLessThan(DEPTH_TOLERANCE_UNITS);
        }
    });

    test("contactHertz is capped at a quarter of the substep rate", () => {
        const cap = QUARTER * DEFAULTS.solverSubsteps * TICKS_PER_SECOND;
        expect(settledBottom(settings => settings.contactHertz = CAPPED_HERTZ)).toBeCloseTo(settledBottom(settings => settings.contactHertz = cap), DEPTH_DIGITS);
    });

    test("a higher contactDampingRatio pushes a deep overlap out more slowly", () => {
        expect(heightAfterPushOut(DEFAULTS.contactDampingRatio)).toBeLessThan(heightAfterPushOut(LIGHT_DAMPING_RATIO));
    });
});
