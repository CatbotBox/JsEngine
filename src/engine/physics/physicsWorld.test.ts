import {describe, expect, test} from "../testing/harness";
import {hitEntities, newWorldWithPhysics, physicsOf} from "../testing/physicsTestRig";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {World} from "../core/world";
import {entityIndexOf} from "../core/entity";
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
import {PhysicsSystemGroup} from "./physicsSystemGroup";
import {NO_TICK, PhysicsWorld} from "./physicsWorld";
import {SphereCollider} from "./sphereCollider";

const Z_AXIS = Vec.alloc3(0, 0, 1);
const TURN_45_RAD = Math.PI / 4;
const UNIT_HALVES = Vec.alloc3(1, 1, 1);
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
        this.seenTick = physicsOf(this.world).latestSnapshotTick;
    }
}

function sphereAt(world: World, x: number, y: number, radius: number): Entity {
    return world.entityManager.createEntity("sphere", [new LocalPosition(x, y, 0), new SphereCollider(radius)]);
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
        const physics = physicsOf(world);
        expect(hitEntities(physics, physics.overlapSphere(1.5, 0, 0, 0.5))).toEqual([near]);
        expect(hitEntities(physics, physics.overlapAABB(8.5, -1, -1, 9.5, 1, 1))).toEqual([far]);
        expect(physics.overlapAABB(4, -1, -1, 6, 1, 1)).toBe(0);
    });

    test("a box query turns with its rotation", () => {
        const world = newWorldWithPhysics();
        const sphere = sphereAt(world, 1.3, 1.3, 0.5);
        world.step();
        const physics = physicsOf(world);
        const centre = Vec.alloc3(0, 0, 0);
        expect(hitEntities(physics, physics.overlapBox(centre, UNIT_HALVES, Vec.alloc4(0, 0, 0, 1)))).toEqual([sphere]);
        expect(physics.overlapBox(centre, UNIT_HALVES, Quaternions.qFromAxisAngle(Z_AXIS, TURN_45_RAD))).toBe(0);
    });

    test("pairs are computed once per tick and recomputed the next", () => {
        const world = newWorldWithPhysics();
        const mover = sphereAt(world, 0, 0, 1);
        sphereAt(world, 1, 0, 1);
        world.step();
        const physics = physicsOf(world);
        const first = physics.pairs();
        expect(physics.pairs()).toBe(first);
        expect(first.pairCount).toBe(1);
        world.entityManager.getComponent<LocalPosition>(mover, LocalPosition)!.x = 20;
        world.step();
        expect(physics.pairs().pairCount).toBe(0);
    });

    test("a compound part queries with its whole body, reported once, and touches nothing in the gap between its parts", () => {
        const world = newWorldWithPhysics(), em = world.entityManager;
        const body = em.createEntity("body", [new LocalPosition(), new LocalToWorld(), new PhysicsBody(BodyMotionType.Static)]);
        const left = em.createEntity("left", [new LocalPosition(-1, 0, 0), new SphereCollider(1), new Parent(body)]);
        em.createEntity("right", [new LocalPosition(1, 0, 0), new SphereCollider(1), new Parent(body)]);
        const beyondRight = sphereAt(world, 3, 0, 1), inGap = sphereAt(world, 0, 1.4, 0.5);
        world.step();
        const physics = physicsOf(world);
        expect(hitEntities(physics, physics.overlapSphere(0, 0, 0, 0.5))).toEqual([body]);
        for (const queried of [left, body]) expect(touchingEntity(physics, queried)).toEqual([beyondRight]);
        expect([touchingEntity(physics, beyondRight), touchingEntity(physics, inGap)]).toEqual([[body], []]);
    });

    test("an entity without colliders, even in a destroyed part's place, or one that joined after the snapshot, touches nothing", () => {
        const world = newWorldWithPhysics(), em = world.entityManager;
        const body = em.createEntity("body", [new LocalPosition(), new LocalToWorld(), new PhysicsBody(BodyMotionType.Static), new SphereCollider(1)]);
        const part = em.createEntity("part", [new LocalPosition(), new SphereCollider(1), new Parent(body)]);
        sphereAt(world, 0, 0, 1);
        world.step();
        em.destroyEntity(part);
        const plain = em.createEntity("plain", [new LocalPosition()]);
        expect(entityIndexOf(plain)).toBe(entityIndexOf(part));
        world.step();
        const late = sphereAt(world, 0, 0, 1), physics = physicsOf(world);
        expect([physics.overlapEntity(plain), physics.overlapEntity(late)]).toEqual([0, 0]);
    });

    test("a stale tick reads as empty, while the latest snapshot still answers", () => {
        const world = newWorldWithPhysics();
        const a = sphereAt(world, 0, 0, 1), b = sphereAt(world, 1, 0, 1);
        world.step();
        const physics = physicsOf(world), sealedTick = world.time.tickCount;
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
        const physics = physicsOf(world);
        expect(probe.seenTick).toBe(NO_TICK);
        expect(physics.latestSnapshotTick).toBe(world.time.tickCount);
        const version = physics.latestSnapshotVersion;
        world.step();
        expect(probe.seenTick).toBe(NO_TICK);
        expect(physics.latestSnapshotVersion).toBe(version + 1);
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
        const physics = physicsOf(world);
        expect(physics.pairs().pairCount).toBeGreaterThan(0);
        for (const box of boxes) expect(touchingEntity(physics, box)).toEqual(partnersInPairs(physics, box));
    });
});
