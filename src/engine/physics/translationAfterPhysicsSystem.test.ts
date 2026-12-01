import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {Component, ComponentType} from "../core/component";
import {createSystems} from "../core/createSystems";
import type {AverageStat} from "../datatypes";
import {DebugWorld, updateOrderLabel} from "../core/debugWorld";
import type {Entity} from "../core/entity";
import {getOwner} from "../core/ownership";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {World} from "../core/world";
import {Vec} from "../math/types/vec";
import {MotionSystem} from "../motion/motionSystem";
import {Velocity} from "../motion/velocity";
import {RenderingSystemGroup} from "../rendering/renderingSystemGroup";
import {TransformInterpolationBlendSystem} from "../rendering/transformInterpolationBlendSystem";
import {TransformInterpolationCaptureSystem} from "../rendering/transformInterpolationCaptureSystem";
import {TransformInterpolationRestoreSystem} from "../rendering/transformInterpolationRestoreSystem";
import {InterpolatedTransform} from "../translation/interpolatedTransform";
import {LocalPosition} from "../translation/localPosition";
import {LocalToWorld} from "../translation/localToWorld";
import {LocalToWorldSystem} from "../translation/localToWorldSystem";
import {Parent} from "../translation/parent";
import {TranslationSystemGroup} from "../translation/translationSystemGroup";
import {AABBCollider} from "./aabbCollider";
import {AfterPhysicsSystemGroup} from "./afterPhysicsSystemGroup";
import {BodyMotionType} from "./bodyMotionType";
import {BoxCollider} from "./boxCollider";
import {ContactSolverSystem} from "./contactSolverSystem";
import {NO_SLOT} from "./ownerSlots";
import {PhysicsBody} from "./physicsBody";
import {PhysicsSettings} from "./physicsSettings";
import {PhysicsSystemGroup} from "./physicsSystemGroup";
import {PHYSICS_SYSTEMS} from "./physicsSystems";
import {RIGID_BODY_SYSTEMS} from "./rigidBodySystems";
import {Sleeping} from "./sleeping";
import {SphereCollider} from "./sphereCollider";
import {TranslationAfterPhysicsSystem} from "./translationAfterPhysicsSystem";

const MS_PER_SECOND = 1000;
const TICKS_PER_SECOND = 60;
const TICK_MS = MS_PER_SECOND / TICKS_PER_SECOND;
const FRAME_MS = 4;
const HALF_TICK = 0.5;
const F32_DIGITS = 5;
const HALF_UNIT = 0.5;
const SLOP_UNITS = new PhysicsSettings().contactSlopUnits;
const FLOOR_HALF_UNITS = 20, FLOOR_HALF_THICKNESS_UNITS = 0.5;
const SINK_UNITS = 0.01;
const NOT_MOVED_UNITS = 0;
const MAX_SLEEP_TICKS = 300;
const ONE_PASS = 1, TWO_PASSES = 2;
const BETWEEN_PHYSICS_AND_RERUN_PRIORITY = 100.5;
const BLOCK_ROWS = 128;
const BODY_ROWS = 2 * BLOCK_ROWS, STILL_ROWS = 3 * BLOCK_ROWS;
const MOVING_ROW = BLOCK_ROWS + 72;
const FIRST_BLOCK = 0, SECOND_BLOCK = 1;
const TICKS = 3;
const NOT_FOUND = -1;
const STILL_BLOCKS = [0, 1, 2];

class Probed extends Component {
}

class TranslationPassCounter extends System {
    public passes = 0;

    override systemGroup() {
        return TranslationSystemGroup;
    }

    onUpdate(): void {
        this.passes++;
    }
}

class StampBeforeRerun extends System {
    public stamp = 0;

    override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override priority(): number {
        return BETWEEN_PHYSICS_AND_RERUN_PRIORITY;
    }

    onUpdate(): void {
        this.stamp = this.world.changeStamps.current;
    }
}

class PresentedProbe extends System {
    public readonly presentedPositions: number[][] = [];
    private readonly probed = this.createEntityQuery([Probed, LocalToWorld]);

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TransformInterpolationBlendSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TransformInterpolationRestoreSystem];
    }

    onUpdate(): void {
        this.probed.stream({read: {localToWorld: LocalToWorld}}).consume(row => {
            this.presentedPositions.push(Vec.toArray(row.localToWorld.position));
        });
    }
}

function newWorld(world: World = new World({platform: new MemoryPlatform()})): World {
    world.getOrCreateSystem(MotionSystem);
    createSystems(world, PHYSICS_SYSTEMS);
    createSystems(world, RIGID_BODY_SYSTEMS);
    return world;
}

function velocityOf(x: number, y: number, z: number): Velocity {
    const velocity = new Velocity();
    velocity.xUnitsPerSecond = x;
    velocity.yUnitsPerSecond = y;
    velocity.zUnitsPerSecond = z;
    return velocity;
}

function spawnFloor(world: World): Entity {
    return world.entityManager.createEntity("floor", [new LocalPosition(0, -FLOOR_HALF_THICKNESS_UNITS, 0), new AABBCollider(FLOOR_HALF_UNITS, FLOOR_HALF_THICKNESS_UNITS, FLOOR_HALF_UNITS)]);
}

function positionAt(world: World, entity: Entity): number[] {
    return Vec.toArray(world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!.xyz);
}

function worldPositionAt(world: World, entity: Entity): number[] {
    return Vec.toArray(world.entityManager.getComponent<LocalToWorld>(entity, LocalToWorld)!.position);
}

function expectCloseTo(actual: readonly number[], expected: readonly number[]): void {
    expect(actual.length).toBe(expected.length);
    actual.forEach((value, index) => expect(value).toBeCloseTo(expected[index], F32_DIGITS));
}

function passesInOneTick(world: World): number {
    const counter = world.getOrCreateSystem(TranslationPassCounter);
    counter.passes = 0;
    world.step(TICK_MS);
    return counter.passes;
}

function localToWorldBlockChanged(world: World, entity: Entity, block: number, since: number): boolean {
    return getOwner(world, entity)!.getColumn(ComponentType.of(LocalToWorld))!.blockChangedSince(block, since);
}

function presentedProbe(world: World): PresentedProbe {
    world.getOrCreateSystem(RenderingSystemGroup);
    return world.getOrCreateSystem(PresentedProbe);
}

function timingSamplesOf(debugWorld: DebugWorld, system: System): number {
    const stats = (debugWorld as unknown as {_systemPerfStat: Map<System, AverageStat>})._systemPerfStat;
    return stats.get(system)!.sampleSize;
}

describe("TranslationAfterPhysicsSystem", () => {
    test("it sits in the after-physics group, which the root runs right after the physics group and before interpolation capture", () => {
        const world = newWorld();
        world.getOrCreateSystem(RenderingSystemGroup);
        const order = world.rootSystemGroup!.systems.map(system => system.constructor);
        const physicsAt = order.indexOf(PhysicsSystemGroup);
        const afterPhysics = world.tryGetSystem(AfterPhysicsSystemGroup)!;
        expect(physicsAt).not.toBe(NOT_FOUND);
        expect(order[physicsAt + 1]).toBe(AfterPhysicsSystemGroup);
        expect(afterPhysics.systems.includes(world.tryGetSystem(TranslationAfterPhysicsSystem)!)).toBe(true);
        expect(order.indexOf(TransformInterpolationCaptureSystem)).toBeGreaterThan(physicsAt + 1);
    });

    test("rendering sees a body's LocalToWorld moved by this tick's solve", () => {
        const world = newWorld();
        const probe = presentedProbe(world);
        spawnFloor(world);
        const startY = HALF_UNIT - SINK_UNITS;
        const ball = world.entityManager.createEntity("ball", [new LocalPosition(0, startY, 0), new LocalToWorld(), new SphereCollider(HALF_UNIT), velocityOf(0, -1, 0), new PhysicsBody(), new Probed()]);
        world.step(TICK_MS);
        const solver = world.tryGetSystem(ContactSolverSystem)!.solver, slot = solver.steppedSlotOf(ball);
        expect(slot).not.toBe(NO_SLOT);
        const solvedY = solver.deltas.positionY[slot];
        expect(solvedY).not.toBe(NOT_MOVED_UNITS);
        expectCloseTo(positionAt(world, ball), [0, startY + solvedY, 0]);
        expect(probe.presentedPositions).toEqual([positionAt(world, ball)]);
    });

    test("it reruns translation on a tick where a body moved, and not on one where every body is still or asleep", () => {
        const world = newWorld();
        spawnFloor(world);
        const lift = world.entityManager.createEntity("lift", [new LocalPosition(5, 0, 0), new LocalToWorld(), new Velocity(), new PhysicsBody(BodyMotionType.Kinematic)]);
        const crate = world.entityManager.createEntity("crate", [new LocalPosition(0, HALF_UNIT - SLOP_UNITS, 0), new LocalToWorld(), new BoxCollider(HALF_UNIT, HALF_UNIT, HALF_UNIT), new Velocity(), new PhysicsBody()]);
        const rerun = world.tryGetSystem(TranslationAfterPhysicsSystem)!;
        for (let tick = 0; tick < MAX_SLEEP_TICKS && !world.entityManager.hasComponent(crate, Sleeping); tick++) world.step(TICK_MS);
        expect(world.entityManager.hasComponent(crate, Sleeping)).toBe(true);
        expect([passesInOneTick(world), rerun.requirementsMet]).toEqual([ONE_PASS, false]);
        world.entityManager.getComponent<Velocity>(lift, Velocity)!.yUnitsPerSecond = 1;
        expect([passesInOneTick(world), rerun.requirementsMet]).toEqual([TWO_PASSES, false]);
    });

    test("the rerun visits only the LocalToWorld blocks whose positions physics wrote", () => {
        const world = newWorld();
        const stampProbe = world.getOrCreateSystem(StampBeforeRerun);
        const bodies: Entity[] = [], still: Entity[] = [];
        for (let row = 0; row < BODY_ROWS; row++) {
            const velocity = velocityOf(row === MOVING_ROW ? 1 : 0, 0, 0);
            bodies.push(world.entityManager.createEntity("body", [new LocalPosition(), new LocalToWorld(), velocity, new PhysicsBody(BodyMotionType.Kinematic)]));
        }
        for (let row = 0; row < STILL_ROWS; row++) still.push(world.entityManager.createEntity("still", [new LocalPosition(), new LocalToWorld()]));
        world.step(TICK_MS);
        world.step(TICK_MS);
        const since = stampProbe.stamp;
        expect(localToWorldBlockChanged(world, bodies[0], FIRST_BLOCK, since)).toBe(false);
        expect(localToWorldBlockChanged(world, bodies[0], SECOND_BLOCK, since)).toBe(true);
        expect(STILL_BLOCKS.some(block => localToWorldBlockChanged(world, still[0], block, since))).toBe(false);
        expect(worldPositionAt(world, bodies[MOVING_ROW])).toEqual(positionAt(world, bodies[MOVING_ROW]));
    });

    test("a compound part under a moved body gets its LocalToWorld in the same tick", () => {
        const world = newWorld();
        const body = world.entityManager.createEntity("body", [new LocalPosition(0, 5, 0), new LocalToWorld(), new Velocity(), new PhysicsBody()]);
        const part = world.entityManager.createEntity("part", [new LocalPosition(1, 0, 0), new LocalToWorld(), new SphereCollider(HALF_UNIT), new Parent(body)]);
        world.step(TICK_MS);
        const [x, y, z] = positionAt(world, body);
        expect(y).toBeLessThan(5);
        expectCloseTo(worldPositionAt(world, part), [x + 1, y, z]);
    });

    test("interpolated bodies capture the matrix physics moved them to", () => {
        const world = newWorld();
        const probe = presentedProbe(world);
        world.entityManager.createEntity("lift", [new LocalPosition(), new LocalToWorld(), velocityOf(TICKS_PER_SECOND, 0, 0), new PhysicsBody(BodyMotionType.Kinematic), new InterpolatedTransform(), new Probed()]);
        world.stepSimulation(TICK_MS);
        world.stepSimulation(TICK_MS);
        world.renderFrame(FRAME_MS, HALF_TICK);
        expectCloseTo(probe.presentedPositions[0], [1 + HALF_TICK, 0, 0]);
    });
});

describe("TranslationAfterPhysicsSystem in a DebugWorld", () => {
    test("the update order labels it ↻ TranslationSystemGroup, and translation's own entries time only their first passes", () => {
        const debugWorld = newWorld(new DebugWorld({platform: new MemoryPlatform()})) as DebugWorld;
        debugWorld.entityManager.createEntity("lift", [new LocalPosition(), new LocalToWorld(), velocityOf(1, 0, 0), new PhysicsBody(BodyMotionType.Kinematic)]);
        for (let tick = 0; tick < TICKS; tick++) debugWorld.step(TICK_MS);
        expect(timingSamplesOf(debugWorld, debugWorld.tryGetSystem(TranslationAfterPhysicsSystem)!)).toBe(TICKS);
        expect(timingSamplesOf(debugWorld, debugWorld.tryGetSystem(TranslationSystemGroup)!)).toBe(TICKS);
        expect(timingSamplesOf(debugWorld, debugWorld.tryGetSystem(LocalToWorldSystem)!)).toBe(TICKS);
        expect(updateOrderLabel(debugWorld.tryGetSystem(TranslationAfterPhysicsSystem)!)).toBe("↻ TranslationSystemGroup");
    });
});
