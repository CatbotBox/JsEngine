import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {createSystems} from "../core/createSystems";
import {World} from "../core/world";
import type {Component} from "../core/component";
import type {Entity} from "../core/entity";
import {LocalPosition} from "../translation/localPosition";
import {LocalToWorld} from "../translation/localToWorld";
import {Parent} from "../translation/parent";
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

function newWorldWithPhysics(): World {
    const world = new World({platform: new MemoryPlatform()});
    createSystems(world, PHYSICS_SYSTEMS);
    return world;
}

function spawn(world: World, x: number, parentOrNull: Entity | null, body: boolean, collider: boolean, trigger: boolean = NO_TRIGGER): Entity {
    const components: Component[] = [new LocalPosition(x, 0, 0), new LocalToWorld()];
    if (parentOrNull !== null) components.push(new Parent(parentOrNull));
    if (body) components.push(new PhysicsBody());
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
        world.entityManager.addComponent(holder, new PhysicsBody());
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
