import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {createSystems} from "../core/createSystems";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {World} from "../core/world";
import type {Entity} from "../core/entity";
import {Mulberry32Random} from "../math/randomSource";
import {Quaternions} from "../math/quaternions";
import {Vec} from "../math/types/vec";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {LocalToWorld} from "../translation/localToWorld";
import {Parent} from "../translation/parent";
import {BodyMotionType} from "./bodyMotionType";
import {BroadphaseSystem} from "./broadphaseSystem";
import {BoxCollider} from "./boxCollider";
import {ColliderGatherSystem} from "./colliderGatherSystem";
import {PhysicsBody} from "./physicsBody";
import {PhysicsSettings} from "./physicsSettings";
import {PhysicsSystemGroup} from "./physicsSystemGroup";
import {PHYSICS_SYSTEMS} from "./physicsSystems";
import {NO_TICK, PhysicsWorld} from "./physicsWorld";
import {SphereCollider} from "./sphereCollider";

const Z_AXIS = Vec.alloc3(0, 0, 1);
const TURN_45_RAD = Math.PI / 4;
const UNIT_HALVES = Vec.alloc3(1, 1, 1);
const DEEP_Z = 3;
const IGNORE_Z = true;
const DISABLED = false;
const NO_CANDIDATE_FILTER = null;
const BOXES = 60, BOX_SEED = 5, BOX_FIELD_UNITS = 8, MIN_BOX_HALF_UNITS = 0.3, MAX_BOX_HALF_UNITS = 1.2, MAX_TURN_RAD = Math.PI;

class MidGatherProbe extends System {
    public seenTick = 0;

    override systemGroup() {
        return PhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ColliderGatherSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [BroadphaseSystem];
    }

    onUpdate(): void {
        this.seenTick = this.world.resources.get(PhysicsWorld).latestSnapshotTick;
    }
}

function newWorldWithPhysics(): World {
    const world = new World({platform: new MemoryPlatform()});
    createSystems(world, PHYSICS_SYSTEMS);
    return world;
}

function sphereAt(world: World, x: number, y: number, radius: number): Entity {
    return world.entityManager.createEntity("sphere", [new LocalPosition(x, y, 0), new SphereCollider(radius)]);
}

function hitEntities(physics: PhysicsWorld, count: number): Entity[] {
    return Array.from(physics.hits.subarray(0, count), slot => physics.entityOf(slot));
}

function touchingEntity(physics: PhysicsWorld, entity: Entity): Entity[] {
    return hitEntities(physics, physics.overlapEntity(entity)).sort((a, b) => a - b);
}

function partnersInPairs(physics: PhysicsWorld, entity: Entity): Entity[] {
    const pairs = physics.pairs(), partners: Entity[] = [];
    for (let k = 0; k < pairs.pairCount; k++) {
        const a = physics.entityOf(pairs.pairA[k]), b = physics.entityOf(pairs.pairB[k]);
        if (a === entity) partners.push(b);
        else if (b === entity) partners.push(a);
    }
    return partners.sort((a, b) => a - b);
}

describe("PhysicsWorld", () => {
    test("reads as empty before the physics systems first run", () => {
        const world = newWorldWithPhysics();
        sphereAt(world, 0, 0, 1);
        const physics = world.resources.getOrCreate(PhysicsWorld);
        expect(physics.overlapSphere(0, 0, 0, 1)).toBe(0);
        expect(physics.pairs().pairCount).toBe(0);
        expect(physics.latestSnapshotTick).toBe(NO_TICK);
    });

    test("sphere, AABB and box queries report the owners they touch", () => {
        const world = newWorldWithPhysics();
        const near = sphereAt(world, 0, 0, 1), far = sphereAt(world, 10, 0, 1);
        world.step();
        const physics = world.resources.get(PhysicsWorld);
        expect(hitEntities(physics, physics.overlapSphere(1.5, 0, 0, 0.5))).toEqual([near]);
        expect(hitEntities(physics, physics.overlapAABB(8.5, -1, -1, 9.5, 1, 1))).toEqual([far]);
        expect(physics.overlapAABB(4, -1, -1, 6, 1, 1)).toBe(0);
    });

    test("a box query turns with its rotation", () => {
        const world = newWorldWithPhysics();
        const sphere = sphereAt(world, 1.3, 1.3, 0.5);
        world.step();
        const physics = world.resources.get(PhysicsWorld);
        const centre = Vec.alloc3(0, 0, 0);
        expect(hitEntities(physics, physics.overlapBox(centre, UNIT_HALVES, Vec.alloc4(0, 0, 0, 1)))).toEqual([sphere]);
        expect(physics.overlapBox(centre, UNIT_HALVES, Quaternions.qFromAxisAngle(Z_AXIS, TURN_45_RAD))).toBe(0);
    });

    test("a query touching several parts of one body reports the body once", () => {
        const world = newWorldWithPhysics(), em = world.entityManager;
        const body = em.createEntity("body", [new LocalPosition(), new LocalToWorld(), new PhysicsBody(BodyMotionType.Static)]);
        em.createEntity("left", [new LocalPosition(-1, 0, 0), new SphereCollider(1), new Parent(body)]);
        em.createEntity("right", [new LocalPosition(1, 0, 0), new SphereCollider(1), new Parent(body)]);
        world.step();
        const physics = world.resources.get(PhysicsWorld);
        expect(hitEntities(physics, physics.overlapSphere(0, 0, 0, 1))).toEqual([body]);
    });

    test("pairs are computed once per tick and recomputed the next", () => {
        const world = newWorldWithPhysics();
        const mover = sphereAt(world, 0, 0, 1);
        sphereAt(world, 1, 0, 1);
        world.step();
        const physics = world.resources.get(PhysicsWorld);
        const first = physics.pairs();
        expect(physics.pairs()).toBe(first);
        expect(first.pairCount).toBe(1);
        world.entityManager.getComponent<LocalPosition>(mover, LocalPosition)!.x = 20;
        world.step();
        expect(physics.pairs().pairCount).toBe(0);
    });

    test("boxes pair with spheres through the same list", () => {
        const world = newWorldWithPhysics();
        sphereAt(world, 0, 0, 1);
        world.entityManager.createEntity("box", [new LocalPosition(1.5, 0, 0), new BoxCollider(1, 1, 1)]);
        world.step();
        expect(world.resources.get(PhysicsWorld).pairs().pairCount).toBe(1);
    });

    test("an entity query reports the owners touching its owner, leaving the owner itself out", () => {
        const world = newWorldWithPhysics();
        const a = sphereAt(world, 0, 0, 1), b = sphereAt(world, 1.5, 0, 1), far = sphereAt(world, 10, 0, 1);
        world.step();
        const physics = world.resources.get(PhysicsWorld);
        expect(touchingEntity(physics, a)).toEqual([b]);
        expect(touchingEntity(physics, b)).toEqual([a]);
        expect(touchingEntity(physics, far)).toEqual([]);
    });

    test("a compound part queries with its whole body, and a body root without its own collider resolves to itself", () => {
        const world = newWorldWithPhysics(), em = world.entityManager;
        const body = em.createEntity("body", [new LocalPosition(), new LocalToWorld(), new PhysicsBody(BodyMotionType.Static)]);
        const left = em.createEntity("left", [new LocalPosition(-1, 0, 0), new SphereCollider(1), new Parent(body)]);
        em.createEntity("right", [new LocalPosition(1, 0, 0), new SphereCollider(1), new Parent(body)]);
        const beyondRight = sphereAt(world, 3, 0, 1);
        world.step();
        const physics = world.resources.get(PhysicsWorld);
        expect(touchingEntity(physics, left)).toEqual([beyondRight]);
        expect(touchingEntity(physics, body)).toEqual([beyondRight]);
        expect(touchingEntity(physics, beyondRight)).toEqual([body]);
    });

    test("an entity without colliders, or one that joined after the snapshot, touches nothing", () => {
        const world = newWorldWithPhysics();
        sphereAt(world, 0, 0, 1);
        const plain = world.entityManager.createEntity("plain", [new LocalPosition()]);
        world.step();
        const late = sphereAt(world, 0, 0, 1), physics = world.resources.get(PhysicsWorld);
        expect(physics.overlapEntity(plain)).toBe(0);
        expect(physics.overlapEntity(late)).toBe(0);
    });

    test("a stale tick reads as empty, while the latest snapshot still answers", () => {
        const world = newWorldWithPhysics();
        const a = sphereAt(world, 0, 0, 1), b = sphereAt(world, 1, 0, 1);
        world.step();
        const physics = world.resources.get(PhysicsWorld), sealedTick = world.time.tickCount;
        world.tryGetSystem(PhysicsSystemGroup)!.enabled = DISABLED;
        world.step();
        expect(physics.overlapEntity(a)).toBe(0);
        expect(physics.latestSnapshotTick).toBe(sealedTick);
        expect(hitEntities(physics, physics.overlapEntityInLatestSnapshot(a, NO_CANDIDATE_FILTER, physics.hits))).toEqual([b]);
    });

    test("the broadphase seals the snapshot: no tick while a gather is open, one version per broadphase", () => {
        const world = newWorldWithPhysics(), probe = world.getOrCreateSystem(MidGatherProbe);
        sphereAt(world, 0, 0, 1);
        world.step();
        const physics = world.resources.get(PhysicsWorld);
        expect(probe.seenTick).toBe(NO_TICK);
        expect(physics.latestSnapshotTick).toBe(world.time.tickCount);
        const version = physics.latestSnapshotVersion;
        world.step();
        expect(probe.seenTick).toBe(NO_TICK);
        expect(physics.latestSnapshotVersion).toBe(version + 1);
    });

    test("with ignoreZ an entity query touches owners at other depths", () => {
        const world = newWorldWithPhysics();
        world.resources.getOrCreate(PhysicsSettings).ignoreZ = IGNORE_Z;
        const shallow = sphereAt(world, 0, 0, 1);
        const deep = world.entityManager.createEntity("deep", [new LocalPosition(1.5, 0, DEEP_Z), new SphereCollider(1)]);
        world.step();
        expect(touchingEntity(world.resources.get(PhysicsWorld), shallow)).toEqual([deep]);
    });

    test("turned boxes crowded together: each box's entity query names exactly its partners in pairs()", () => {
        const world = newWorldWithPhysics(), random = new Mulberry32Random(BOX_SEED), em = world.entityManager;
        const between = (min: number, max: number) => min + random.next() * (max - min);
        const half = () => between(MIN_BOX_HALF_UNITS, MAX_BOX_HALF_UNITS), place = () => between(0, BOX_FIELD_UNITS);
        const boxes = Array.from({length: BOXES}, () => {
            const turn = new LocalRotation();
            turn.xyzw = Quaternions.qFromAxisAngle(Vec.alloc3(between(-1, 1), between(-1, 1), between(-1, 1)), between(0, MAX_TURN_RAD));
            return em.createEntity("box", [new LocalPosition(place(), place(), place()), turn, new BoxCollider(half(), half(), half())]);
        });
        world.step();
        const physics = world.resources.get(PhysicsWorld);
        expect(physics.pairs().pairCount).toBeGreaterThan(0);
        for (const box of boxes) expect(touchingEntity(physics, box)).toEqual(partnersInPairs(physics, box));
    });
});
