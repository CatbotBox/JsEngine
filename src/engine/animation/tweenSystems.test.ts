import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {createSystems} from "../core/createSystems";
import type {Entity} from "../core/entity";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import {World} from "../core/world";
import {Quaternions} from "../math/quaternions";
import {Vec, Vec3} from "../math/types/vec";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {LocalScale} from "../translation/localScale";
import {Ease} from "./easing";
import {LoopMode} from "./loopMode";
import {TweenEnd} from "./tweenEnd";
import {TweenPosition} from "./tweenPosition";
import {TWEEN_POSITION_SYSTEMS} from "./tweenPositionSystem";
import {TweenRotation} from "./tweenRotation";
import {TWEEN_ROTATION_SYSTEMS} from "./tweenRotationSystem";
import {TweenScale} from "./tweenScale";
import {TWEEN_SCALE_SYSTEMS} from "./tweenScaleSystem";

const DURATION_MS = 1000;
const HALF_MS = 500;
const QUARTER_MS = 250;
const DELAY_MS = 500;
const F32_DIGITS = 6;
const TARGET_X = 10;
const MOVED_X = 2;
const SCALE_TO = 3;
const ORIGIN = Vec3.alloc(0, 0, 0);
const Z_AXIS = Vec3.alloc(0, 0, 1);
const QUARTER_TURN_RADIANS = Math.PI / 2;
const EIGHTH_TURN_RADIANS = Math.PI / 4;
const PING_PONG_STEPS = 9;

function newWorld(): World {
    const world = new World({platform: new MemoryPlatform()});
    world.getOrCreateSystem(EntityCommandBufferSystem);
    createSystems(world, TWEEN_POSITION_SYSTEMS);
    createSystems(world, TWEEN_SCALE_SYSTEMS);
    createSystems(world, TWEEN_ROTATION_SYSTEMS);
    return world;
}

function positionOf(world: World, entity: Entity): number[] {
    return Vec.toArray(world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!.xyz);
}

function tweenPositionOf(world: World, entity: Entity): TweenPosition | undefined {
    return world.entityManager.getComponent<TweenPosition>(entity, TweenPosition);
}

function expectCloseTo(actual: readonly number[], expected: readonly number[], digits: number): void {
    expect(actual.length).toBe(expected.length);
    actual.forEach((value, index) => expect(value).toBeCloseTo(expected[index], digits));
}

function movingEntity(world: World): Entity {
    return world.entityManager.createEntity("mover", [new LocalPosition()]);
}

describe("tween systems", () => {
    test("TweenPosition moves halfway at half time and lands exactly on its target", () => {
        const world = newWorld(), entity = movingEntity(world);
        TweenPosition.start(world.entityManager, entity, Vec3.alloc(TARGET_X, -TARGET_X, 1), DURATION_MS);
        world.step(HALF_MS);
        expect(positionOf(world, entity)).toEqual([TARGET_X / 2, -TARGET_X / 2, 0.5]);
        world.step(HALF_MS);
        expect(positionOf(world, entity)).toEqual([TARGET_X, -TARGET_X, 1]);
    });

    test("TweenScale grows from the current scale", () => {
        const world = newWorld();
        const entity = world.entityManager.createEntity("grower", [new LocalScale()]);
        TweenScale.start(world.entityManager, entity, Vec3.alloc(SCALE_TO, SCALE_TO, SCALE_TO), DURATION_MS);
        world.step(HALF_MS);
        expect(Vec.toArray(world.entityManager.getComponent<LocalScale>(entity, LocalScale)!.xyz)).toEqual([2, 2, 2]);
    });

    test("TweenRotation slerps: identity to a quarter turn about Z is an eighth turn at half time", () => {
        const world = newWorld();
        const entity = world.entityManager.createEntity("spinner", [new LocalRotation()]);
        TweenRotation.start(world.entityManager, entity, Quaternions.qFromAxisAngle(Z_AXIS, QUARTER_TURN_RADIANS), DURATION_MS);
        world.step(HALF_MS);
        const rotation = Vec.toArray(world.entityManager.getComponent<LocalRotation>(entity, LocalRotation)!.xyzw);
        expectCloseTo(rotation, Vec.toArray(Quaternions.qFromAxisAngle(Z_AXIS, EIGHTH_TURN_RADIANS)), F32_DIGITS);
    });

    test("TweenRotation takes the shorter way when the target is in the opposite hemisphere", () => {
        const world = newWorld();
        const entity = world.entityManager.createEntity("spinner", [new LocalRotation()]);
        const negatedQuarterTurn = Vec.toArray(Quaternions.qFromAxisAngle(Z_AXIS, QUARTER_TURN_RADIANS)).map(value => -value);
        const to = Vec.of<4>(negatedQuarterTurn);
        TweenRotation.start(world.entityManager, entity, to, DURATION_MS);
        world.step(HALF_MS);
        const rotation = Vec.toArray(world.entityManager.getComponent<LocalRotation>(entity, LocalRotation)!.xyzw);
        expectCloseTo(rotation, Vec.toArray(Quaternions.qFromAxisAngle(Z_AXIS, EIGHTH_TURN_RADIANS)), F32_DIGITS);
        world.step(HALF_MS);
        expect(Vec.toArray(world.entityManager.getComponent<LocalRotation>(entity, LocalRotation)!.xyzw)).toEqual(Vec.toArray(to));
    });

    test("fromCurrent captures the position at the end of the delay", () => {
        const world = newWorld(), entity = movingEntity(world);
        TweenPosition.start(world.entityManager, entity, Vec3.alloc(TARGET_X, 0, 0), DURATION_MS, {delayMs: DELAY_MS});
        world.step(QUARTER_MS);
        expect(positionOf(world, entity)).toEqual([0, 0, 0]);
        world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!.x = MOVED_X;
        world.step(QUARTER_MS);
        expect(positionOf(world, entity)).toEqual([MOVED_X, 0, 0]);
        expect(Vec.toArray(tweenPositionOf(world, entity)!.from)).toEqual([MOVED_X, 0, 0]);
        expect(tweenPositionOf(world, entity)!.fromCurrent).toBe(false);
        world.step(HALF_MS);
        expect(positionOf(world, entity)).toEqual([(MOVED_X + TARGET_X) / 2, 0, 0]);
    });

    test("a given from is used instead of the current value", () => {
        const world = newWorld(), entity = movingEntity(world);
        TweenPosition.start(world.entityManager, entity, Vec3.alloc(TARGET_X, 0, 0), DURATION_MS, {from: Vec3.alloc(-TARGET_X, 0, 0)});
        world.step(QUARTER_MS);
        expect(positionOf(world, entity)).toEqual([-TARGET_X / 2, 0, 0]);
    });

    test("RemoveComponent drops the tween after the completing step, with the target exactly at to", () => {
        const world = newWorld(), entity = movingEntity(world);
        const to = Vec3.alloc(0.1, 0.2, 0.3);
        TweenPosition.start(world.entityManager, entity, to, DURATION_MS, {ease: Ease.ElasticOut});
        world.step(HALF_MS);
        expect(tweenPositionOf(world, entity)).toBeDefined();
        world.step(HALF_MS);
        expect(tweenPositionOf(world, entity)).toBeUndefined();
        expect(positionOf(world, entity)).toEqual(Vec.toArray(to));
    });

    test("Keep leaves a finished tween that writes nothing more", () => {
        const world = newWorld(), entity = movingEntity(world);
        TweenPosition.start(world.entityManager, entity, Vec3.alloc(TARGET_X, 0, 0), DURATION_MS, {onComplete: TweenEnd.Keep});
        world.step(DURATION_MS);
        const tween = tweenPositionOf(world, entity)!;
        expect(tween.finished).toBe(true);
        world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!.x = MOVED_X;
        world.step(HALF_MS);
        expect(positionOf(world, entity)).toEqual([MOVED_X, 0, 0]);
        expect(tween.elapsedMs).toBe(DURATION_MS);
    });

    test("DestroyEntity destroys the entity after the completing step", () => {
        const world = newWorld(), entity = movingEntity(world);
        TweenPosition.start(world.entityManager, entity, Vec3.alloc(TARGET_X, 0, 0), DURATION_MS, {onComplete: TweenEnd.DestroyEntity});
        world.step(HALF_MS);
        expect(world.entityManager.exists(entity)).toBe(true);
        world.step(HALF_MS);
        expect(world.entityManager.exists(entity)).toBe(false);
    });

    test("PingPong goes there and back across several steps and never completes", () => {
        const world = newWorld(), entity = movingEntity(world);
        TweenPosition.start(world.entityManager, entity, Vec3.alloc(TARGET_X, 0, 0), DURATION_MS, {loop: LoopMode.PingPong});
        const xs: number[] = [];
        for (let i = 0; i < PING_PONG_STEPS; i++) {
            world.step(QUARTER_MS);
            xs.push(positionOf(world, entity)[0]);
        }
        expect(xs).toEqual([2.5, 5, 7.5, 10, 7.5, 5, 2.5, 0, 2.5]);
        expect(tweenPositionOf(world, entity)!.finished).toBe(false);
    });

    test("start through the EntityManager replaces a running tween", () => {
        const world = newWorld(), entity = movingEntity(world);
        TweenPosition.start(world.entityManager, entity, Vec3.alloc(TARGET_X, 0, 0), DURATION_MS);
        world.step(HALF_MS);
        const replacement = TweenPosition.start(world.entityManager, entity, ORIGIN, DURATION_MS);
        expect(tweenPositionOf(world, entity)!.to).toBe(replacement.to);
        world.step(HALF_MS);
        expect(positionOf(world, entity)).toEqual([TARGET_X / 4, 0, 0]);
    });

    test("start through the EntityCommandBuffer adds a tween and replaces a running one", () => {
        const world = newWorld(), entity = movingEntity(world);
        const buffer = world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
        const first = TweenPosition.start(buffer, entity, Vec3.alloc(TARGET_X, 0, 0), DURATION_MS);
        buffer.playback(world.entityManager);
        expect(tweenPositionOf(world, entity)!.to).toBe(first.to);
        world.step(HALF_MS);
        const replacement = TweenPosition.start(buffer, entity, ORIGIN, DURATION_MS);
        buffer.playback(world.entityManager);
        expect(tweenPositionOf(world, entity)!.to).toBe(replacement.to);
        world.step(HALF_MS);
        expect(positionOf(world, entity)).toEqual([TARGET_X / 4, 0, 0]);
    });

    test("start through the EntityCommandBuffer right after spawning keeps the spawned position", () => {
        const world = newWorld();
        const buffer = world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
        const entity = buffer.createEntity("spawned", [new LocalPosition(MOVED_X, 0, 0)]);
        TweenPosition.start(buffer, entity, Vec3.alloc(TARGET_X, 0, 0), DURATION_MS);
        buffer.playback(world.entityManager);
        expect(positionOf(world, entity)).toEqual([MOVED_X, 0, 0]);
        world.step(HALF_MS);
        expect(positionOf(world, entity)).toEqual([(MOVED_X + TARGET_X) / 2, 0, 0]);
    });

    test("a tween on an entity without its target adds the target through setup", () => {
        const world = newWorld();
        const em = world.entityManager;
        const positioned = em.createEntity("positioned");
        TweenPosition.start(em, positioned, Vec3.alloc(TARGET_X, 0, 0), DURATION_MS);
        const scaled = em.createEntity("scaled", [new TweenScale()]);
        const buffer = world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
        const rotated = em.createEntity("rotated");
        TweenRotation.start(buffer, rotated, Quaternions.qFromAxisAngle(Z_AXIS, QUARTER_TURN_RADIANS), DURATION_MS);
        buffer.playback(em);
        expect([em.hasComponent(positioned, LocalPosition), em.hasComponent(scaled, LocalScale), em.hasComponent(rotated, LocalRotation)]).toEqual([true, true, true]);
        world.step(HALF_MS);
        expect(positionOf(world, positioned)).toEqual([TARGET_X / 2, 0, 0]);
    });
});
