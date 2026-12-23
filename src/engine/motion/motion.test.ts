import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {CLAMPED_STEP_MS, ClampedMotionSystem, velocityOf} from "../testing/physicsTestRig";
import {World} from "../core";
import type {Entity} from "../core";
import {Vec} from "../math/types/vec";
import {LocalPosition} from "../translation/localPosition";
import {MovedOutsidePhysics} from "./externallyMoved";
import {Lifetime} from "./lifetime";
import {LifetimeSystem} from "./lifetimeSystem";
import {MotionStep} from "./motionStep";
import {MotionSystem} from "./motionSystem";
import {MS_PER_SECOND} from "../math/units";

const HALF_SECOND_MS = 500;
const LIFETIME_MS = 1200;
const STEPS_BEFORE_EXPIRY = 2;

function newWorld(): World {
    return new World({platform: new MemoryPlatform()});
}

function lifetimeOf(ms: number): Lifetime {
    const lifetime = new Lifetime();
    lifetime.durationMs = ms;
    lifetime.remainingMs = ms;
    return lifetime;
}

function positionOf(world: World, entity: Entity): number[] {
    return Vec.toArray(world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!.xyz);
}

describe("MotionSystem", () => {
    test("moves each position by its velocity over the step, unless it has none or was moved outside physics", () => {
        const world = newWorld();
        world.getOrCreateSystem(MotionSystem);
        const mover = world.entityManager.createEntity("mover", [new LocalPosition(1, 2, 3), velocityOf(2, -4, 8)]);
        const still = world.entityManager.createEntity("still", [new LocalPosition(5, 5, 5)]);
        const ghost = world.entityManager.createEntity("ghost", [new LocalPosition(1, 2, 3), velocityOf(2, -4, 8), new MovedOutsidePhysics()]);
        world.step(HALF_SECOND_MS);
        expect([mover, still, ghost].map(entity => positionOf(world, entity))).toEqual([[2, 0, 7], [5, 5, 5], [1, 2, 3]]);
    });

    test("a subclass chooses the step it integrates over, and the step and its tick are published", () => {
        const world = newWorld();
        world.getOrCreateSystem(ClampedMotionSystem);
        expect(world.resources.tryGet(MotionStep)).toBeDefined();
        const mover = world.entityManager.createEntity("mover", [new LocalPosition(), velocityOf(10, 0, 0)]);
        world.step(HALF_SECOND_MS);
        const step = world.resources.get(MotionStep);
        expect(positionOf(world, mover)).toEqual([1, 0, 0]);
        expect([step.stepSeconds, step.tick]).toEqual([CLAMPED_STEP_MS / MS_PER_SECOND, world.time.tickCount]);
    });
});

describe("LifetimeSystem", () => {
    test("counts down and destroys an entity once its lifetime runs out", () => {
        const world = newWorld();
        world.getOrCreateSystem(LifetimeSystem);
        const expiring = world.entityManager.createEntity("expiring", [lifetimeOf(LIFETIME_MS)]);
        for (let step = 0; step < STEPS_BEFORE_EXPIRY; step++) world.step(HALF_SECOND_MS);
        expect(world.entityManager.exists(expiring)).toBe(true);
        expect(world.entityManager.getComponent<Lifetime>(expiring, Lifetime)!.remainingMs).toBe(LIFETIME_MS - STEPS_BEFORE_EXPIRY * HALF_SECOND_MS);
        world.step(HALF_SECOND_MS);
        expect(world.entityManager.exists(expiring)).toBe(false);
    });
});
