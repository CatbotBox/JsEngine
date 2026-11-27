import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import {EntityQuery} from "../core/entityQuery";
import {World} from "../core/world";
import {Vec} from "../math/types/vec";
import {LocalToWorld} from "../translation/localToWorld";
import {PhysicsBody} from "./physicsBody";
import {SphereCollider} from "./sphereCollider";

const KEPT_X = 5;
const RADIUS_UNITS = 2.5, CHANGED_RADIUS_UNITS = 4;

function newWorld(): World {
    return new World({platform: new MemoryPlatform()});
}

function movedLocalToWorld(): LocalToWorld {
    const localToWorld = new LocalToWorld();
    localToWorld.position = Vec.alloc3(KEPT_X, 0, 0);
    return localToWorld;
}

function columnRadii(world: World): number[] {
    const radii: number[] = [];
    new EntityQuery(world, [SphereCollider]).stream({read: {sphere: SphereCollider}}).consumeSpans(({start, end, cols}) => {
        for (let i = start; i < end; i++) radii.push(cols.sphere![i]);
    });
    return radii;
}

describe("SphereCollider", () => {
    test("adds LocalToWorld to an entity that lacks one", () => {
        const world = newWorld();
        const entity = world.entityManager.createEntity("sphere", [new SphereCollider()]);
        expect(world.entityManager.hasComponent(entity, LocalToWorld)).toBe(true);
    });

    test("keeps an existing LocalToWorld, added directly or through a command buffer", () => {
        const world = newWorld(), em = world.entityManager;
        const direct = em.createEntity("direct", [movedLocalToWorld()]);
        em.addComponent(direct, new SphereCollider());
        const buffer = world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
        const buffered = buffer.createEntity("buffered", [new SphereCollider(), movedLocalToWorld()]);
        world.step();
        for (const entity of [direct, buffered]) expect(Vec.x(em.getComponent<LocalToWorld>(entity, LocalToWorld)!.position)).toBe(KEPT_X);
    });

    test("keeps its radius in the archetype's float column, across an archetype move", () => {
        const world = newWorld(), em = world.entityManager;
        const entity = em.createEntity("sphere", [new SphereCollider(RADIUS_UNITS)]);
        expect(columnRadii(world)).toEqual([RADIUS_UNITS]);
        em.getComponent<SphereCollider>(entity, SphereCollider)!.radiusUnits = CHANGED_RADIUS_UNITS;
        em.addComponent(entity, new PhysicsBody());
        expect(columnRadii(world)).toEqual([CHANGED_RADIUS_UNITS]);
        expect(em.getComponent<SphereCollider>(entity, SphereCollider)!.radiusUnits).toBe(CHANGED_RADIUS_UNITS);
    });
});
