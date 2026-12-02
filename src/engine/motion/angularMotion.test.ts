import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {createSystems} from "../core/createSystems";
import type {Entity} from "../core/entity";
import type {System, SystemCtor} from "../core/system";
import {ComponentType} from "../core/componentType";
import {World} from "../core/world";
import {Quaternions} from "../math/quaternions";
import {Vec} from "../math/types/vec";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {registerEngineComponentSchemas} from "../scene/engineComponentSchemas";
import {parseSceneDocument} from "../scene/sceneDocument";
import {serializeWorld} from "../scene/sceneSerialization";
import {deserializeInto} from "../scene/sceneDeserialization";
import {LocalRotation} from "../translation/localRotation";
import {ANGULAR_MOTION_SYSTEMS} from "./angularMotionSystem";
import {AngularVelocity} from "./angularVelocity";
import {MotionStep} from "./motionStep";
import {MotionSystem} from "./motionSystem";
import {MS_PER_SECOND} from "../math/units";

const HALF_SECOND_MS = 500;
const CLAMPED_STEP_MS = 100;
const ONE_MS = 1;
const HALF = 0.5;
const ONE_RADIAN = 1;
const ONE_RADIAN_PER_SECOND = 1;
const QUARTER_TURN_RADIANS = Math.PI / 2;
const QUARTER_TURN_STEPS = 1000;
const QUARTER_TURN_RADIANS_PER_SECOND = QUARTER_TURN_RADIANS * MS_PER_SECOND / (QUARTER_TURN_STEPS * ONE_MS);
const F32_DIGITS = 6;
const INTEGRATION_DIGITS = 3;
const DISABLED = false, ENABLED = true;
const NO_MOTION_SYSTEM = null;
const X_AXIS = Vec.alloc3(1, 0, 0);
const Y_AXIS = Vec.alloc3(0, 1, 0);
const MOTION_CATEGORY = "Motion";
const NEXT_INDEX = 1;

class ClampedMotionSystem extends MotionSystem {
    protected override stepMs(): number {
        return Math.min(super.stepMs(), CLAMPED_STEP_MS);
    }
}

function newWorld(motionOrNull: SystemCtor<System> | null = MotionSystem): World {
    const world = new World({platform: new MemoryPlatform()});
    if (motionOrNull !== null) world.getOrCreateSystem(motionOrNull);
    createSystems(world, ANGULAR_MOTION_SYSTEMS);
    return world;
}

function angularVelocityOf(x: number, y: number, z: number): AngularVelocity {
    const angular = new AngularVelocity();
    angular.xRadiansPerSecond = x;
    angular.yRadiansPerSecond = y;
    angular.zRadiansPerSecond = z;
    return angular;
}

function spin(world: World, name: string, rotation: LocalRotation, angular: AngularVelocity): Entity {
    return world.entityManager.createEntity(name, [rotation, angular]);
}

function rotationAt(world: World, entity: Entity): number[] {
    return Vec.toArray(world.entityManager.getComponent<LocalRotation>(entity, LocalRotation)!.xyzw);
}

function rotationOf(quaternion: Quaternions.Quaternion): LocalRotation {
    const [x, y, z, w] = Vec.toArray(quaternion);
    return new LocalRotation(x, y, z, w);
}

function oneStepFromIdentityAboutZ(stepMs: number): number[] {
    const z = HALF * ONE_RADIAN_PER_SECOND * stepMs / MS_PER_SECOND, length = Math.sqrt(z * z + 1);
    return [0, 0, z / length, 1 / length];
}

function expectCloseTo(actual: readonly number[], expected: readonly number[], digits: number): void {
    expect(actual.length).toBe(expected.length);
    actual.forEach((value, index) => expect(value).toBeCloseTo(expected[index], digits));
}

describe("AngularMotionSystem", () => {
    test("runs right after MotionSystem in the before-translation group, also when it is created first", () => {
        const world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...ANGULAR_MOTION_SYSTEMS, MotionSystem]);
        const systems = world.tryGetSystem(BeforeTranslationSystemGroup)!.systems;
        expect(systems.indexOf(world.tryGetSystem(ANGULAR_MOTION_SYSTEMS[0])!)).toBe(systems.indexOf(world.tryGetSystem(MotionSystem)!) + NEXT_INDEX);
    });

    test("one step turns the rotation by q + step / 2 * (angular velocity * q), normalised", () => {
        const world = newWorld(), top = spin(world, "top", new LocalRotation(), angularVelocityOf(0, 0, ONE_RADIAN_PER_SECOND));
        world.step(HALF_SECOND_MS);
        expectCloseTo(rotationAt(world, top), oneStepFromIdentityAboutZ(HALF_SECOND_MS), F32_DIGITS);
    });

    test("angular velocity turns around the parent-space axes, not the entity's own", () => {
        const world = newWorld();
        const tilted = Quaternions.qFromAxisAngle(X_AXIS, QUARTER_TURN_RADIANS);
        const top = spin(world, "top", rotationOf(tilted), angularVelocityOf(0, QUARTER_TURN_RADIANS_PER_SECOND, 0));
        for (let step = 0; step < QUARTER_TURN_STEPS; step++) world.step(ONE_MS);
        const expected = Quaternions.qMul(Quaternions.qFromAxisAngle(Y_AXIS, QUARTER_TURN_RADIANS), tilted);
        expectCloseTo(rotationAt(world, top), Vec.toArray(expected), INTEGRATION_DIGITS);
    });

    test("zero angular velocity leaves the rotation exactly as it was", () => {
        const world = newWorld();
        const start = rotationOf(Quaternions.qFromAxisAngle(X_AXIS, ONE_RADIAN));
        const still = spin(world, "still", start, angularVelocityOf(0, 0, 0));
        const before = rotationAt(world, still);
        world.step(HALF_SECOND_MS);
        world.step(HALF_SECOND_MS);
        expect(rotationAt(world, still)).toEqual(before);
    });

    test("a motion system subclass that clamps its step clamps rotation's step too", () => {
        const world = newWorld(ClampedMotionSystem), top = spin(world, "top", new LocalRotation(), angularVelocityOf(0, 0, ONE_RADIAN_PER_SECOND));
        world.step(HALF_SECOND_MS);
        expectCloseTo(rotationAt(world, top), oneStepFromIdentityAboutZ(CLAMPED_STEP_MS), F32_DIGITS);
    });

    test("MotionSystem runs and publishes its step when only angular velocities exist", () => {
        const world = newWorld();
        spin(world, "top", new LocalRotation(), angularVelocityOf(0, 0, ONE_RADIAN_PER_SECOND));
        world.step(HALF_SECOND_MS);
        const step = world.resources.get(MotionStep);
        expect([step.stepSeconds, step.tick]).toEqual([HALF_SECOND_MS / MS_PER_SECOND, world.time.tickCount]);
    });

    test("a tick where the motion system did not run turns nothing", () => {
        const world = newWorld(), top = spin(world, "top", new LocalRotation(), angularVelocityOf(0, 0, ONE_RADIAN_PER_SECOND));
        world.step(HALF_SECOND_MS);
        const turned = rotationAt(world, top), motion = world.tryGetSystem(MotionSystem)!;
        motion.enabled = DISABLED;
        world.step(HALF_SECOND_MS);
        expect(rotationAt(world, top)).toEqual(turned);
        motion.enabled = ENABLED;
        world.step(HALF_SECOND_MS);
        expect(rotationAt(world, top)).not.toEqual(turned);
    });

    test("angular velocity with no motion system throws, naming the entity", () => {
        const world = newWorld(NO_MOTION_SYSTEM);
        const top = spin(world, "top", new LocalRotation(), angularVelocityOf(0, 0, ONE_RADIAN_PER_SECOND));
        expect(() => world.step(HALF_SECOND_MS)).toThrow(`"top" (entity ${top}) has AngularVelocity but no motion system to turn it`);
    });
});

describe("AngularVelocity schema", () => {
    test("the engine registers AngularVelocity under Motion and it round-trips through a scene document", () => {
        const registry = new ComponentSchemaRegistry();
        registerEngineComponentSchemas(registry);
        const schema = registry.byType(ComponentType.of(AngularVelocity))!;
        expect(schema.category).toBe(MOTION_CATEGORY);
        expect(schema.fields.map(field => field.key)).toEqual(["xRadiansPerSecond", "yRadiansPerSecond", "zRadiansPerSecond"]);
        const source = newWorld();
        source.entityManager.createEntity("top", [new LocalRotation(), angularVelocityOf(1, -2, 3)]);
        const saved = serializeWorld(source, registry);
        expect(saved.document.entities[0].components.AngularVelocity).toEqual({xRadiansPerSecond: 1, yRadiansPerSecond: -2, zRadiansPerSecond: 3});
        const target = newWorld();
        deserializeInto(target, registry, parseSceneDocument(JSON.stringify(saved.document)));
        expect(serializeWorld(target, registry).document).toEqual(saved.document);
    });
});
