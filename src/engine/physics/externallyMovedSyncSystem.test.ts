import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {createSystems} from "../core/createSystems";
import type {Entity} from "../core/entity";
import {World} from "../core/world";
import {Vec} from "../math/types/vec";
import {ANGULAR_MOTION_SYSTEMS} from "../motion/angularMotionSystem";
import {AngularVelocity} from "../motion/angularVelocity";
import {ExternallyMoved} from "../motion/externallyMoved";
import {MotionSystem} from "../motion/motionSystem";
import {Velocity} from "../motion/velocity";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {registerEngineComponentSchemas} from "../scene/engineComponentSchemas";
import {parseSceneDocument} from "../scene/sceneDocument";
import {serializeWorld} from "../scene/sceneSerialization";
import {deserializeInto} from "../scene/sceneDeserialization";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {BodyMotionType} from "./bodyMotionType";
import {PhysicsBody} from "./physicsBody";
import {PhysicsSettings} from "./physicsSettings";
import {PHYSICS_SYSTEMS} from "./physicsSystems";
import {RIGID_BODY_SYSTEMS} from "./rigidBodySystems";

const HALF_SECOND_MS = 500;
const IDENTITY_ROTATION = [0, 0, 0, 1];

function newWorld(): World {
    const world = new World({platform: new MemoryPlatform()});
    world.getOrCreateSystem(MotionSystem);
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

function spinAboutZ(radiansPerSecond: number): AngularVelocity {
    const angular = new AngularVelocity();
    angular.zRadiansPerSecond = radiansPerSecond;
    return angular;
}

function positionAt(world: World, entity: Entity): number[] {
    return Vec.toArray(world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!.xyz);
}

function rotationAt(world: World, entity: Entity): number[] {
    return Vec.toArray(world.entityManager.getComponent<LocalRotation>(entity, LocalRotation)!.xyzw);
}

describe("ExternallyMoved", () => {
    test("a body carries it from the moment it is created, so the motion systems never move or turn it", () => {
        const world = new World({platform: new MemoryPlatform()});
        world.getOrCreateSystem(MotionSystem);
        createSystems(world, ANGULAR_MOTION_SYSTEMS);
        const wall = world.entityManager.createEntity("wall", [new LocalPosition(), new LocalRotation(), velocityOf(1, 0, 0), spinAboutZ(1), new PhysicsBody(BodyMotionType.Static)]);
        expect(world.entityManager.hasComponent(wall, ExternallyMoved)).toBe(true);
        world.step(HALF_SECOND_MS);
        expect([positionAt(world, wall), rotationAt(world, wall)]).toEqual([[0, 0, 0], IDENTITY_ROTATION]);
    });

    test("an entity without a body is still moved and turned by the motion systems next to bodies", () => {
        const world = newWorld();
        world.entityManager.createEntity("box", [new LocalPosition(), new LocalRotation(), velocityOf(2, 0, 0), spinAboutZ(1), new PhysicsBody()]);
        const drone = world.entityManager.createEntity("drone", [new LocalPosition(), new LocalRotation(), velocityOf(2, 0, 0), spinAboutZ(1)]);
        world.step(HALF_SECOND_MS);
        expect(positionAt(world, drone)).toEqual([1, 0, 0]);
        expect(rotationAt(world, drone)).not.toEqual(IDENTITY_ROTATION);
    });

    test("removing PhysicsBody at runtime hands the entity back to the motion systems after the next tick", () => {
        const world = newWorld();
        const crate = world.entityManager.createEntity("crate", [new LocalPosition(), velocityOf(2, 0, 0), new PhysicsBody(BodyMotionType.Kinematic)]);
        world.step(HALF_SECOND_MS);
        world.entityManager.removeComponent(crate, PhysicsBody);
        world.step(HALF_SECOND_MS);
        expect([positionAt(world, crate), world.entityManager.hasComponent(crate, ExternallyMoved)]).toEqual([[1, 0, 0], false]);
        world.step(HALF_SECOND_MS);
        expect(positionAt(world, crate)).toEqual([2, 0, 0]);
    });

    test("removed from a body it comes back, and only physics keeps moving the body", () => {
        const world = newWorld();
        const crate = world.entityManager.createEntity("crate", [new LocalPosition(), velocityOf(2, 0, 0), new PhysicsBody(BodyMotionType.Kinematic)]);
        world.entityManager.removeComponent(crate, ExternallyMoved);
        world.step(HALF_SECOND_MS);
        expect(world.entityManager.hasComponent(crate, ExternallyMoved)).toBe(true);
        const afterRepair = positionAt(world, crate);
        world.step(HALF_SECOND_MS);
        expect(positionAt(world, crate)).toEqual([afterRepair[0] + 1, 0, 0]);
    });

    test("scenes never save it and loading a body adds it back", () => {
        const registry = new ComponentSchemaRegistry();
        registerEngineComponentSchemas(registry);
        const source = newWorld();
        source.entityManager.createEntity("crate", [new LocalPosition(), new Velocity(), new PhysicsBody()]);
        const saved = serializeWorld(source, registry);
        expect(saved.report.skippedComponentTypes).toEqual([]);
        expect(Object.keys(saved.document.entities[0].components).includes("ExternallyMoved")).toBe(false);
        const target = newWorld();
        const loaded = deserializeInto(target, registry, parseSceneDocument(JSON.stringify(saved.document)));
        expect(target.entityManager.hasComponent(loaded.entities[0], ExternallyMoved)).toBe(true);
        expect(serializeWorld(target, registry).document).toEqual(saved.document);
    });
});
