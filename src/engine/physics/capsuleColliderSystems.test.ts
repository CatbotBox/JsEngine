import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {Component} from "../core/component";
import {createSystems} from "../core/createSystems";
import type {Entity} from "../core/entity";
import {System} from "../core/system";
import {World} from "../core/world";
import {Vec} from "../math/types/vec";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {LocalScale} from "../translation/localScale";
import {LocalToWorld} from "../translation/localToWorld";
import {Parent} from "../translation/parent";
import {AfterPhysicsSystemGroup} from "./afterPhysicsSystemGroup";
import {BodyMembershipSystem} from "./bodyMembershipSystem";
import {BodyMotionType} from "./bodyMotionType";
import {BroadphaseSystem} from "./broadphaseSystem";
import {CapsuleCollider} from "./capsuleCollider";
import {CapsuleColliderGatherSystem} from "./capsuleColliderGatherSystem";
import {CAPSULE_COLLIDER_SYSTEMS} from "./capsuleColliderSystems";
import {ColliderGatherSystem} from "./colliderGatherSystem";
import {ContactEvents} from "./contactEvents";
import {PhysicsBody} from "./physicsBody";
import {PhysicsCasts} from "./physicsCasts";
import {BROADPHASE_PRIORITY, COLLIDER_GATHER_PRIORITY, PHYSICS_SYSTEM_GROUP_PRIORITY, SHAPE_EXTENSION_GATHER_PRIORITY} from "./physicsPriorities";
import {PhysicsSettings} from "./physicsSettings";
import {PhysicsSystemGroup} from "./physicsSystemGroup";
import {PHYSICS_SYSTEMS} from "./physicsSystems";
import {PhysicsWorld} from "./physicsWorld";
import {SphereCollider} from "./sphereCollider";

const AFTER_PHYSICS_PRIORITY = PHYSICS_SYSTEM_GROUP_PRIORITY + 1;
const RADIUS_UNITS = 0.5, HALF_HEIGHT_UNITS = 1;
const POINT = 0;
const CLOSE_DIGITS = 9, FLOAT32_DIGITS = 6;
const LOCAL_Y_TO_MINUS_X = [0.5, -0.5, 0.5, 0.5] as const;
const LOCAL_Y_TO_Z = [0.5, 0.5, 0.5, 0.5] as const;
const QUARTER_TURN_ABOUT_Z = [0, 0, Math.SQRT1_2, Math.SQRT1_2] as const;
const IGNORE_Z = true;
const DOWN = Vec.alloc3(0, -1, 0), ALONG_X = Vec.alloc3(1, 0, 0);
const FAR_UNITS = 100;

class Probe extends Component {
}

class ProbeContacts extends System {
    public readonly contacts = new ContactEvents(this, [Probe]);
    public entered = 0;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override priority(): number {
        return AFTER_PHYSICS_PRIORITY;
    }

    onUpdate(): void {
        this.contacts.update();
        this.entered += this.contacts.entered.count;
    }
}

class Caster extends System {
    public readonly casts = new PhysicsCasts(this);

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override priority(): number {
        return AFTER_PHYSICS_PRIORITY;
    }

    onUpdate(): void {
    }
}

function newWorld(lists: readonly (typeof PHYSICS_SYSTEMS)[] = [PHYSICS_SYSTEMS, CAPSULE_COLLIDER_SYSTEMS]): World {
    const world = new World({platform: new MemoryPlatform()});
    for (const list of lists) createSystems(world, list);
    return world;
}

function lyingCapsule(world: World, name: string, x: number, y: number, z: number, extra: readonly Component[] = []): Entity {
    return world.entityManager.createEntity(name, [new LocalPosition(x, y, z), new LocalRotation(...LOCAL_Y_TO_MINUS_X), new LocalToWorld(),
        new CapsuleCollider(RADIUS_UNITS, HALF_HEIGHT_UNITS), ...extra]);
}

function hitsAt(world: World, x: number, y: number, z: number = 0, radius: number = POINT): Entity[] {
    const physics = world.resources.get(PhysicsWorld);
    return Array.from(physics.hits.subarray(0, physics.overlapSphere(x, y, z, radius)), slot => physics.entityOf(slot));
}

function groupSystems(world: World): unknown[] {
    return world.tryGetSystem(PhysicsSystemGroup)!.systems.map(system => system.constructor);
}

describe("CAPSULE_COLLIDER_SYSTEMS", () => {
    test("they put the capsule gather in the physics group between the collider gather and the broadphase", () => {
        expect([COLLIDER_GATHER_PRIORITY < SHAPE_EXTENSION_GATHER_PRIORITY, SHAPE_EXTENSION_GATHER_PRIORITY < BROADPHASE_PRIORITY]).toEqual([true, true]);
        expect(groupSystems(newWorld())).toEqual([BodyMembershipSystem, ColliderGatherSystem, CapsuleColliderGatherSystem, BroadphaseSystem]);
    });

    test("created alone they bring the rest of the physics pipeline", () => {
        expect(groupSystems(newWorld([CAPSULE_COLLIDER_SYSTEMS]))).toEqual([BodyMembershipSystem, ColliderGatherSystem, CapsuleColliderGatherSystem, BroadphaseSystem]);
    });

    test("a world whose only colliders are capsules runs the physics group, and losing the last capsule stops it", () => {
        const world = newWorld();
        world.step();
        expect(world.tryGetSystem(PhysicsSystemGroup)!.requirementsMet).toBe(false);
        const capsule = lyingCapsule(world, "capsule", 0, 0, 0);
        world.step();
        expect(world.tryGetSystem(PhysicsSystemGroup)!.requirementsMet).toBe(true);
        expect(hitsAt(world, 1.4, 0)).toEqual([capsule]);
        world.entityManager.destroyEntity(capsule);
        expect(world.tryGetSystem(PhysicsSystemGroup)!.requirementsMet).toBe(false);
    });

    test("a world without them ignores capsules and runs its other colliders as before", () => {
        const world = newWorld([PHYSICS_SYSTEMS]);
        lyingCapsule(world, "capsule", 0, 0, 0);
        world.step();
        expect(world.tryGetSystem(PhysicsSystemGroup)!.requirementsMet).toBe(false);
        const ball = world.entityManager.createEntity("ball", [new LocalPosition(5, 0, 0), new SphereCollider(RADIUS_UNITS)]);
        world.step();
        expect([hitsAt(world, 0, 0), hitsAt(world, 5, 0)]).toEqual([[], [ball]]);
    });

    test("a capsule on a child of a turned, scaled parent takes the parent's transform", () => {
        const world = newWorld(), em = world.entityManager;
        const parent = em.createEntity("parent", [new LocalPosition(10, 0, 0), new LocalRotation(...QUARTER_TURN_ABOUT_Z), new LocalScale(2, 2, 2), new LocalToWorld()]);
        em.createEntity("capsule", [new LocalPosition(1, 0, 0), new CapsuleCollider(0.25, 1), new Parent(parent)]);
        world.step();
        expect([hitsAt(world, 7.55, 2).length, hitsAt(world, 7.45, 2).length]).toEqual([1, 0]);
        expect([hitsAt(world, 10, 2.45).length, hitsAt(world, 10, 2.55).length, hitsAt(world, 12.4, 2).length]).toEqual([1, 0, 1]);
    });

    test("a capsule under a body is one of its parts, including capsules made before the capsule systems", () => {
        const world = newWorld([PHYSICS_SYSTEMS]), em = world.entityManager;
        const body = em.createEntity("body", [new LocalPosition(), new LocalToWorld(), new PhysicsBody(BodyMotionType.Static)]);
        em.createEntity("capsule", [new LocalPosition(3, 0, 0), new CapsuleCollider(), new Parent(body)]);
        world.step();
        expect(hitsAt(world, 3, 0)).toEqual([]);
        createSystems(world, CAPSULE_COLLIDER_SYSTEMS);
        world.step();
        expect(hitsAt(world, 3, 0.9)).toEqual([body]);
    });

    test("overlap queries, pairs, overlapEntity and ContactEvents follow the capsule's rounded shape, not its bounds", () => {
        const world = newWorld(), em = world.entityManager, reader = world.getOrCreateSystem(ProbeContacts);
        const capsule = lyingCapsule(world, "capsule", 0, 0, 0);
        const probe = em.createEntity("probe", [new LocalPosition(1.45, 0.45, 0), new SphereCollider(0.05), new Probe()]);
        world.step();
        const physics = world.resources.get(PhysicsWorld);
        expect([physics.overlapAABB(-1.49, -0.49, -0.1, -1.41, -0.41, 0.1), physics.pairs().pairCount, physics.overlapEntity(probe), reader.entered]).toEqual([0, 0, 0, 0]);
        const eighthTurn = Vec.alloc4(0, 0, Math.sin(Math.PI / 8), Math.cos(Math.PI / 8)), smallHalves = Vec.alloc3(0.05, 0.05, 0.05);
        expect(physics.overlapBox(Vec.alloc3(-1.45, -0.45, 0), smallHalves, eighthTurn)).toBe(0);
        expect(physics.overlapBox(Vec.alloc3(-1.3, -0.3, 0), smallHalves, eighthTurn)).toBe(1);
        em.getComponent<LocalPosition>(probe, LocalPosition)!.xyz = Vec.alloc3(1.2, 0.4, 0);
        world.step();
        expect([physics.pairs().pairCount, physics.overlapEntity(probe), reader.entered]).toEqual([1, 1, 1]);
        expect(physics.entityOf(physics.hits[0])).toBe(capsule);
    });

    test("casts hit a capsule on its surface, nearest first, and from inside at distance zero", () => {
        const world = newWorld(), caster = world.getOrCreateSystem(Caster);
        const near = lyingCapsule(world, "near", 0, 0, 0), far = lyingCapsule(world, "far", 5, 0, 0);
        world.step();
        const casts = caster.casts;
        expect(casts.raycast(Vec.alloc3(0.3, 5, 0), DOWN, FAR_UNITS)).toBe(true);
        expect([casts.hit.entity, casts.hit.distanceUnits]).toEqual([near, 4.5]);
        Vec.toArray(casts.hit.point).forEach((value, k) => expect(value).toBeCloseTo([0.3, 0.5, 0][k], FLOAT32_DIGITS));
        Vec.toArray(casts.hit.normal).forEach((value, k) => expect(value).toBeCloseTo([0, 1, 0][k], CLOSE_DIGITS));
        expect(casts.sphereCast(Vec.alloc3(-5, 0.2, 0), 0.25, ALONG_X, FAR_UNITS)).toBe(true);
        expect(casts.hit.entity).toBe(near);
        expect(casts.hit.distanceUnits).toBeCloseTo(-1 - Math.sqrt(0.75 * 0.75 - 0.2 * 0.2) + 5, FLOAT32_DIGITS);
        expect(casts.raycastAll(Vec.alloc3(-5, 0, 0), ALONG_X, FAR_UNITS)).toBe(2);
        expect([casts.entityAt(0), casts.entityAt(1)]).toEqual([near, far]);
        expect([casts.distanceAt(0), casts.distanceAt(1)].map(distance => Math.round(distance * 1e9) / 1e9)).toEqual([3.5, 8.5]);
        expect(casts.raycast(Vec.alloc3(0.9, 0.1, 0), ALONG_X, FAR_UNITS)).toBe(true);
        expect([casts.hit.entity, casts.hit.distanceUnits]).toEqual([near, 0]);
        expect(Vec.toArray(casts.hit.normal)).toEqual([-1, -0, -0]);
    });

    test("ignoring z, a capsule along z overlaps and casts like a circle", () => {
        const world = newWorld(), caster = world.getOrCreateSystem(Caster);
        world.resources.getOrCreate(PhysicsSettings).ignoreZ = IGNORE_Z;
        const standing = world.entityManager.createEntity("standing", [new LocalPosition(2, 1, 4), new LocalRotation(...LOCAL_Y_TO_Z), new LocalToWorld(),
            new CapsuleCollider(RADIUS_UNITS, HALF_HEIGHT_UNITS)]);
        world.step();
        expect([hitsAt(world, 2.45, 1, 9).length, hitsAt(world, 2.55, 1).length]).toEqual([1, 0]);
        expect(caster.casts.raycast(Vec.alloc3(-3, 1, 7), ALONG_X, FAR_UNITS)).toBe(true);
        expect([caster.casts.hit.entity, caster.casts.hit.distanceUnits]).toEqual([standing, 4.5]);
    });
});
