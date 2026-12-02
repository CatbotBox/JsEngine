import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {EntityQuery} from "../core/entityQuery";
import {World} from "../core/world";
import {Vec} from "../math/types/vec";
import {LocalToWorld} from "../translation/localToWorld";
import {AABBCollider} from "./aabbCollider";
import {PhysicsBody} from "./physicsBody";

const KEPT_X = 5;

function newWorld(): World {
    return new World({platform: new MemoryPlatform()});
}

function columnHalfExtents(world: World): number[] {
    const halves: number[] = [];
    new EntityQuery(world, [AABBCollider]).stream({read: {aabb: AABBCollider}}).consumeSpans(({start, end, cols}) => {
        halves.push(...cols.aabb!.subarray(start * AABBCollider.f32Width, end * AABBCollider.f32Width));
    });
    return halves;
}

describe("AABBCollider", () => {
    test("defaults to a unit cube", () => {
        const aabb = new AABBCollider();
        expect([aabb.halfExtentX, aabb.halfExtentY, aabb.halfExtentZ]).toEqual([0.5, 0.5, 0.5]);
    });

    test("adds LocalToWorld when missing and keeps an existing one", () => {
        const world = newWorld(), em = world.entityManager;
        expect(em.hasComponent(em.createEntity("bare", [new AABBCollider()]), LocalToWorld)).toBe(true);
        const moved = new LocalToWorld();
        moved.position = Vec.alloc3(KEPT_X, 0, 0);
        const placed = em.createEntity("placed", [moved, new AABBCollider()]);
        expect(Vec.x(em.getComponent<LocalToWorld>(placed, LocalToWorld)!.position)).toBe(KEPT_X);
    });

    test("keeps its half extents in the archetype's float column, across an archetype move", () => {
        const world = newWorld(), em = world.entityManager;
        const entity = em.createEntity("aabb", [new AABBCollider(1, 2, 3)]);
        expect(columnHalfExtents(world)).toEqual([1, 2, 3]);
        em.getComponent<AABBCollider>(entity, AABBCollider)!.halfExtentZ = 4;
        em.addComponent(entity, new PhysicsBody());
        expect(columnHalfExtents(world)).toEqual([1, 2, 4]);
    });
});
