import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {EntityQuery} from "../core/entityQuery";
import {World} from "../core/world";
import {Vec} from "../math/types/vec";
import {LocalToWorld} from "../translation/localToWorld";
import {BoxCollider} from "./boxCollider";
import {PhysicsBody} from "./physicsBody";

const KEPT_X = 5;

function newWorld(): World {
    return new World({platform: new MemoryPlatform()});
}

function columnHalfExtents(world: World): number[] {
    const halves: number[] = [];
    new EntityQuery(world, [BoxCollider]).stream({read: {box: BoxCollider}}).consumeSpans(({start, end, cols}) => {
        halves.push(...cols.box!.subarray(start * BoxCollider.f32Width, end * BoxCollider.f32Width));
    });
    return halves;
}

describe("BoxCollider", () => {
    test("defaults to a unit cube", () => {
        const box = new BoxCollider();
        expect([box.halfExtentX, box.halfExtentY, box.halfExtentZ]).toEqual([0.5, 0.5, 0.5]);
    });

    test("adds LocalToWorld when missing and keeps an existing one", () => {
        const world = newWorld(), em = world.entityManager;
        expect(em.hasComponent(em.createEntity("bare", [new BoxCollider()]), LocalToWorld)).toBe(true);
        const moved = new LocalToWorld();
        moved.position = Vec.alloc3(KEPT_X, 0, 0);
        const placed = em.createEntity("placed", [moved, new BoxCollider()]);
        expect(Vec.x(em.getComponent<LocalToWorld>(placed, LocalToWorld)!.position)).toBe(KEPT_X);
    });

    test("keeps its half extents in the archetype's float column, across an archetype move", () => {
        const world = newWorld(), em = world.entityManager;
        const entity = em.createEntity("box", [new BoxCollider(1, 2, 3)]);
        expect(columnHalfExtents(world)).toEqual([1, 2, 3]);
        em.getComponent<BoxCollider>(entity, BoxCollider)!.halfExtentX = 4;
        em.addComponent(entity, new PhysicsBody());
        expect(columnHalfExtents(world)).toEqual([4, 2, 3]);
    });
});
