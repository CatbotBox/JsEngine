import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {createSystems} from "../core/createSystems";
import {World} from "../core/world";
import type {Component} from "../core/component";
import type {Entity} from "../core/entity";
import {MotionSystem} from "../motion/motionSystem";
import {Velocity} from "../motion/velocity";
import {LocalPosition} from "../translation/localPosition";
import {LocalToWorld} from "../translation/localToWorld";
import {Parent} from "../translation/parent";
import {BodyMotionType} from "./bodyMotionType";
import {PhysicsBody} from "./physicsBody";
import {PHYSICS_SYSTEMS} from "./physicsSystems";
import {PhysicsWorld} from "./physicsWorld";
import {SphereCollider} from "./sphereCollider";
import {Trigger} from "./trigger";

const RADIUS = 1;
const BODY = true, NO_BODY = false;
const COLLIDER = true, NO_COLLIDER = false;
const TRIGGER = true, NO_TRIGGER = false;
const ROOT = null;
const MOVING = true, NOT_MOVING = false;
const MASSLESS = 0, NEGATIVE_MASS = -1;
const INVALID_MASSES: readonly number[] = [MASSLESS, NEGATIVE_MASS, Number.NaN, Number.POSITIVE_INFINITY];

function newWorldWithPhysics(): World {
    const world = new World({platform: new MemoryPlatform()});
    createSystems(world, PHYSICS_SYSTEMS);
    return world;
}

function spawn(world: World, x: number, parentOrNull: Entity | null, body: boolean, collider: boolean, trigger: boolean = NO_TRIGGER): Entity {
    const components: Component[] = [new LocalPosition(x, 0, 0), new LocalToWorld()];
    if (parentOrNull !== null) components.push(new Parent(parentOrNull));
    if (body) components.push(new PhysicsBody(parentOrNull === ROOT ? BodyMotionType.Static : BodyMotionType.Kinematic));
    if (collider) components.push(new SphereCollider(RADIUS));
    if (trigger) components.push(new Trigger());
    return world.entityManager.createEntity("spawned", components);
}

function pairNames(world: World): string[] {
    const physics = world.resources.get(PhysicsWorld), pairs = physics.pairs();
    return Array.from({length: pairs.pairCount}, (_, k) =>
        [physics.entityOf(pairs.pairA[k]), physics.entityOf(pairs.pairB[k])].map(e => world.entityManager.nameOf(e)).sort().join("+"));
}

function ownersAt(world: World, x: number): Entity[] {
    const physics = world.resources.get(PhysicsWorld), found = physics.overlapSphere(x, 0, 0, RADIUS / 2);
    return Array.from(physics.hits.subarray(0, found), slot => physics.entityOf(slot));
}

function named(world: World, entity: Entity, name: string): Entity {
    world.entityManager.setName(entity, name);
    return entity;
}

describe("BodyMembershipSystem", () => {
    test("parts of one body never pair with each other", () => {
        const world = newWorldWithPhysics();
        const body = spawn(world, 0, ROOT, BODY, NO_COLLIDER);
        spawn(world, 0, body, NO_BODY, COLLIDER);
        spawn(world, 1, body, NO_BODY, COLLIDER);
        world.step();
        expect(pairNames(world)).toEqual([]);
    });

    test("two parts touching one collider give one pair naming the body", () => {
        const world = newWorldWithPhysics();
        const body = named(world, spawn(world, 0, ROOT, BODY, NO_COLLIDER), "body");
        spawn(world, -1, body, NO_BODY, COLLIDER);
        spawn(world, 1, body, NO_BODY, COLLIDER);
        named(world, spawn(world, 0, ROOT, NO_BODY, COLLIDER), "other");
        world.step();
        expect(pairNames(world)).toEqual(["body+other"]);
    });

    test("a nested body starts its own owner, which pairs with the outer body", () => {
        const world = newWorldWithPhysics();
        const outer = named(world, spawn(world, 0, ROOT, BODY, COLLIDER), "outer");
        named(world, spawn(world, 1, outer, BODY, COLLIDER), "pickup");
        world.step();
        expect(pairNames(world)).toEqual(["outer+pickup"]);
    });

    test("a collider with no body above it owns itself, even on a child", () => {
        const world = newWorldWithPhysics();
        const plain = spawn(world, 0, ROOT, NO_BODY, NO_COLLIDER);
        const child = spawn(world, 5, plain, NO_BODY, COLLIDER);
        world.step();
        expect(ownersAt(world, 5)).toEqual([child]);
    });

    test("re-parenting moves a part from one body to another", () => {
        const world = newWorldWithPhysics();
        const first = spawn(world, 0, ROOT, BODY, NO_COLLIDER), second = spawn(world, 100, ROOT, BODY, NO_COLLIDER);
        const part = spawn(world, 0, first, NO_BODY, COLLIDER);
        world.step();
        expect(ownersAt(world, 0)).toEqual([first]);
        world.entityManager.setComponent(part, new Parent(second));
        world.step();
        expect(ownersAt(world, 100)).toEqual([second]);
        expect(ownersAt(world, 0)).toEqual([]);
    });

    test("a body added to an ancestor later takes over its colliders, and hands them back when destroyed", () => {
        const world = newWorldWithPhysics();
        const holder = spawn(world, 0, ROOT, NO_BODY, NO_COLLIDER);
        const part = spawn(world, 3, holder, NO_BODY, COLLIDER);
        world.step();
        expect(ownersAt(world, 3)).toEqual([part]);
        world.entityManager.addComponent(holder, new PhysicsBody(BodyMotionType.Static));
        world.step();
        expect(ownersAt(world, 3)).toEqual([holder]);
        world.entityManager.destroyEntity(holder);
        world.step();
        expect(ownersAt(world, 3)).toEqual([part]);
    });

    test("a trigger child of a body owns itself and pairs with the body it sits on", () => {
        const world = newWorldWithPhysics();
        const body = named(world, spawn(world, 0, ROOT, BODY, NO_COLLIDER), "body");
        spawn(world, 0, body, NO_BODY, COLLIDER);
        const sensor = named(world, spawn(world, 1.8, body, NO_BODY, COLLIDER, TRIGGER), "sensor");
        world.step();
        expect(ownersAt(world, 0)).toEqual([body]);
        expect(ownersAt(world, 2.3)).toEqual([sensor]);
        expect(pairNames(world)).toEqual(["body+sensor"]);
    });

    test("adding Trigger to a part takes it out of its body, removing it puts it back", () => {
        const world = newWorldWithPhysics();
        const body = spawn(world, 0, ROOT, BODY, NO_COLLIDER);
        const part = spawn(world, 4, body, NO_BODY, COLLIDER);
        world.step();
        expect(ownersAt(world, 4)).toEqual([body]);
        world.entityManager.addComponent(part, new Trigger());
        world.step();
        expect(ownersAt(world, 4)).toEqual([part]);
        world.entityManager.removeComponent(part, Trigger);
        world.step();
        expect(ownersAt(world, 4)).toEqual([body]);
    });

    test("a collider below a trigger still belongs to the nearest body above, a trigger is not a body", () => {
        const world = newWorldWithPhysics();
        const body = spawn(world, 0, ROOT, BODY, NO_COLLIDER);
        const sensor = spawn(world, 0, body, NO_BODY, COLLIDER, TRIGGER);
        spawn(world, 6, sensor, NO_BODY, COLLIDER);
        world.step();
        expect(ownersAt(world, 6)).toEqual([body]);
        expect(ownersAt(world, 0)).toEqual([sensor]);
    });
});

function newWorldWithMotion(): World {
    const world = newWorldWithPhysics();
    world.getOrCreateSystem(MotionSystem);
    return world;
}

function body(world: World, name: string, motionType: BodyMotionType, parentOrNull: Entity | null, velocity: boolean): Entity {
    const components: Component[] = [new LocalPosition(), new LocalToWorld(), new PhysicsBody(motionType)];
    if (parentOrNull !== null) components.push(new Parent(parentOrNull));
    if (velocity) components.push(new Velocity());
    return world.entityManager.createEntity(name, components);
}

describe("BodyMembershipSystem body rules", () => {
    test("a parented dynamic body throws at creation, naming it", () => {
        const world = newWorldWithMotion(), holder = spawn(world, 0, ROOT, NO_BODY, NO_COLLIDER);
        const rider = body(world, "rider", BodyMotionType.Dynamic, holder, MOVING);
        expect(() => world.step()).toThrow(`dynamic body "rider" (entity ${rider}) has a Parent`);
    });

    test("parented static and kinematic bodies are fine", () => {
        const world = newWorldWithMotion(), holder = spawn(world, 0, ROOT, NO_BODY, NO_COLLIDER);
        body(world, "platform", BodyMotionType.Static, holder, NOT_MOVING);
        body(world, "lift", BodyMotionType.Kinematic, holder, MOVING);
        world.step();
        world.step();
    });

    test("switching a parented kinematic body to dynamic throws", () => {
        const world = newWorldWithMotion(), holder = spawn(world, 0, ROOT, NO_BODY, NO_COLLIDER);
        const lift = body(world, "lift", BodyMotionType.Kinematic, holder, MOVING);
        world.step();
        world.entityManager.getComponent<PhysicsBody>(lift, PhysicsBody)!.motionType = BodyMotionType.Dynamic;
        expect(() => world.step()).toThrow(`dynamic body "lift" (entity ${lift}) has a Parent`);
    });

    test("a dynamic body that gains a Parent throws", () => {
        const world = newWorldWithMotion(), holder = spawn(world, 0, ROOT, NO_BODY, NO_COLLIDER);
        const crate = body(world, "crate", BodyMotionType.Dynamic, ROOT, MOVING);
        world.step();
        world.entityManager.addComponent(crate, new Parent(holder));
        expect(() => world.step()).toThrow(`dynamic body "crate" (entity ${crate}) has a Parent`);
    });

    test("a dynamic body without Velocity throws at creation, naming it", () => {
        const world = newWorldWithMotion();
        const crate = body(world, "crate", BodyMotionType.Dynamic, ROOT, NOT_MOVING);
        expect(() => world.step()).toThrow(`dynamic body "crate" (entity ${crate}) has no Velocity`);
    });

    test("removing Velocity from a dynamic body throws", () => {
        const world = newWorldWithMotion();
        const crate = body(world, "crate", BodyMotionType.Dynamic, ROOT, MOVING);
        world.step();
        world.entityManager.removeComponent(crate, Velocity);
        expect(() => world.step()).toThrow(`dynamic body "crate" (entity ${crate}) has no Velocity`);
    });

    test("a dynamic body whose mass is not a positive finite number throws at creation, naming it", () => {
        for (const mass of INVALID_MASSES) {
            const world = newWorldWithMotion();
            const crate = body(world, "crate", BodyMotionType.Dynamic, ROOT, MOVING);
            world.entityManager.getComponent<PhysicsBody>(crate, PhysicsBody)!.mass = mass;
            expect(() => world.step()).toThrow(`dynamic body "crate" (entity ${crate}) has mass ${mass}: set a positive mass, or make it Kinematic or Static`);
        }
    });

    test("static and kinematic bodies may have no mass", () => {
        const world = newWorldWithMotion();
        for (const motionType of [BodyMotionType.Static, BodyMotionType.Kinematic]) {
            const still = body(world, "still", motionType, ROOT, MOVING);
            world.entityManager.getComponent<PhysicsBody>(still, PhysicsBody)!.mass = MASSLESS;
        }
        world.step();
        world.step();
    });

    test("setting a dynamic body's mass to zero later throws", () => {
        const world = newWorldWithMotion();
        const crate = body(world, "crate", BodyMotionType.Dynamic, ROOT, MOVING);
        world.step();
        world.entityManager.getComponent<PhysicsBody>(crate, PhysicsBody)!.mass = MASSLESS;
        expect(() => world.step()).toThrow(`dynamic body "crate" (entity ${crate}) has mass 0`);
    });
});
