import {describe, expect, test} from "../testing/harness";
import {newWorldWithPhysics, newWorldWithRigidBodies, physicsOf} from "../testing/physicsTestRig";
import {World} from "../core/world";
import type {Component} from "../core/component";
import type {Entity} from "../core/entity";
import {Velocity} from "../motion/velocity";
import {LocalPosition} from "../translation/localPosition";
import {LocalToWorld} from "../translation/localToWorld";
import {Parent} from "../translation/parent";
import {BodyMotionType} from "./bodyMotionType";
import {PhysicsBody} from "./physicsBody";
import {SphereCollider} from "./sphereCollider";
import {Trigger} from "./trigger";

const RADIUS = 1;
const BODY = true, NO_BODY = false;
const COLLIDER = true, NO_COLLIDER = false;
const TRIGGER = true, NO_TRIGGER = false;
const ROOT = null;
const MASSLESS = 0, NEGATIVE_MASS = -1;
const LARGEST_FLOAT32 = (2 - 2 ** -23) * 2 ** 127;
const INVALID_MASSES: readonly number[] = [MASSLESS, NEGATIVE_MASS, Number.NaN, Number.POSITIVE_INFINITY, 2 * LARGEST_FLOAT32, Number.MAX_VALUE];

function spawn(world: World, x: number, parentOrNull: Entity | null, body: boolean, collider: boolean, trigger: boolean = NO_TRIGGER): Entity {
    const components: Component[] = [new LocalPosition(x, 0, 0), new LocalToWorld()];
    if (parentOrNull !== null) components.push(new Parent(parentOrNull));
    if (body) components.push(new PhysicsBody(parentOrNull === ROOT ? BodyMotionType.Static : BodyMotionType.Kinematic));
    if (collider) components.push(new SphereCollider(RADIUS));
    if (trigger) components.push(new Trigger());
    return world.entityManager.createEntity("spawned", components);
}

function pairNames(world: World): string[] {
    const physics = physicsOf(world), pairs = physics.pairs();
    return Array.from({length: pairs.pairCount}, (_, k) =>
        [physics.entityOf(pairs.pairA[k]), physics.entityOf(pairs.pairB[k])].map(e => world.entityManager.nameOf(e)).sort().join("+"));
}

function ownersAt(world: World, x: number): Entity[] {
    const physics = physicsOf(world), found = physics.overlapSphere(x, 0, 0, RADIUS / 2);
    return Array.from(physics.hits.subarray(0, found), slot => physics.entityOf(slot));
}

function named(world: World, entity: Entity, name: string): Entity {
    world.entityManager.setName(entity, name);
    return entity;
}

describe("BodyMembershipSystem", () => {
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

type Rule = readonly [string, (world: World) => Entity, (world: World, body: Entity) => void, string];

const BODY_RULES: readonly Rule[] = [
    ["created under a Parent", world => bodyIn(world, BodyMotionType.Dynamic, [new Velocity(), new Parent(holderIn(world))]), unchanged, "has a Parent"],
    ["switched to dynamic under a Parent", world => bodyIn(world, BodyMotionType.Kinematic, [new Velocity(), new Parent(holderIn(world))]),
        (world, body) => physicsBodyOf(world, body).motionType = BodyMotionType.Dynamic, "has a Parent"],
    ["gaining a Parent", world => bodyIn(world, BodyMotionType.Dynamic, [new Velocity()]), (world, body) => world.entityManager.addComponent(body, new Parent(holderIn(world))), "has a Parent"],
    ["created without Velocity", world => bodyIn(world, BodyMotionType.Dynamic, []), unchanged, "has no Velocity"],
    ["losing its Velocity", world => bodyIn(world, BodyMotionType.Dynamic, [new Velocity()]), (world, body) => world.entityManager.removeComponent(body, Velocity), "has no Velocity"],
    ...INVALID_MASSES.map((mass): Rule => [`whose mass is set to ${mass}`, world => bodyIn(world, BodyMotionType.Dynamic, [new Velocity()]),
        (world, body) => physicsBodyOf(world, body).mass = mass, `has mass ${mass}: set a positive mass up to 3.4e+38, or make it Kinematic or Static`]),
];

function unchanged(): void {
}

function holderIn(world: World): Entity {
    return spawn(world, 0, ROOT, NO_BODY, NO_COLLIDER);
}

function bodyIn(world: World, motionType: BodyMotionType, extra: readonly Component[]): Entity {
    return world.entityManager.createEntity("crate", [new LocalPosition(), new LocalToWorld(), new PhysicsBody(motionType), ...extra]);
}

function physicsBodyOf(world: World, body: Entity): PhysicsBody {
    return world.entityManager.getComponent<PhysicsBody>(body, PhysicsBody)!;
}

describe("BodyMembershipSystem body rules", () => {
    for (const [name, create, change, problem] of BODY_RULES) {
        test(`a dynamic body ${name} throws, naming it`, () => {
            const world = newWorldWithRigidBodies(), body = create(world);
            if (change !== unchanged) world.step();
            change(world, body);
            expect(() => world.step()).toThrow(`dynamic body "crate" (entity ${body}) ${problem}`);
        });
    }

    test("a dynamic body may have the largest mass of a 32-bit float", () => {
        const world = newWorldWithRigidBodies();
        physicsBodyOf(world, bodyIn(world, BodyMotionType.Dynamic, [new Velocity()])).mass = LARGEST_FLOAT32;
        world.step();
    });

    test("static and kinematic bodies may have a Parent, no mass and no Velocity", () => {
        const world = newWorldWithRigidBodies();
        for (const motionType of [BodyMotionType.Static, BodyMotionType.Kinematic]) physicsBodyOf(world, bodyIn(world, motionType, [new Parent(holderIn(world))])).mass = MASSLESS;
        world.step();
        world.step();
    });
});
