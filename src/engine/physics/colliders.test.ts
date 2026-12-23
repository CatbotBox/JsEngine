import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {worldPositionAt} from "../testing/physicsTestRig";
import {commandBufferOf} from "../core/entityCommandBufferSystem";
import {EntityQuery} from "../core/entityQuery";
import {World} from "../core/world";
import {Vec} from "../math/types/vec";
import {LocalToWorld} from "../translation/localToWorld";
import {AABBCollider} from "./aabbCollider";
import {BoxCollider} from "./boxCollider";
import {CapsuleCollider} from "./capsuleCollider";
import {PhysicsBody} from "./physicsBody";
import {SphereCollider} from "./sphereCollider";

const DEFAULT_UNITS = 0.5;
const KEPT_POSITION = [5, 0, 0];
const HALF_EXTENTS = ["halfExtentX", "halfExtentY", "halfExtentZ"];
const COLLIDERS = [
    [SphereCollider, ["radiusUnits"]],
    [AABBCollider, HALF_EXTENTS],
    [BoxCollider, HALF_EXTENTS],
    [CapsuleCollider, ["radiusUnits", "halfHeightUnits"]],
] as const;

function movedLocalToWorld(): LocalToWorld {
    const localToWorld = new LocalToWorld();
    localToWorld.position = Vec.alloc3(KEPT_POSITION[0], KEPT_POSITION[1], KEPT_POSITION[2]);
    return localToWorld;
}

describe("colliders", () => {
    for (const [Collider, fields] of COLLIDERS) {
        test(`${Collider.name} defaults to half a unit, brings LocalToWorld and keeps its sizes in the float column across an archetype move`, () => {
            const world = new World({platform: new MemoryPlatform()}), em = world.entityManager, entity = em.createEntity("collider", [new Collider()]);
            const sizes = (): number[] => {
                const collider = em.getComponent(entity, Collider) as unknown as Record<string, number>;
                return fields.map(field => collider[field]);
            };
            const column = (): number[] => {
                const values: number[] = [];
                new EntityQuery(world, [Collider]).stream({read: {collider: Collider}}).consumeSpans(({start, end, cols}) => {
                    values.push(...cols.collider!.subarray(start * Collider.f32Width, end * Collider.f32Width));
                });
                return values;
            };
            expect([sizes(), column()]).toEqual([fields.map(() => DEFAULT_UNITS), fields.map(() => DEFAULT_UNITS)]);
            expect(em.hasComponent(entity, LocalToWorld)).toBe(true);
            const changed = fields.map((_, k) => k + 2);
            fields.forEach((field, k) => (em.getComponent(entity, Collider) as unknown as Record<string, number>)[field] = changed[k]);
            em.addComponent(entity, new PhysicsBody());
            expect([sizes(), column()]).toEqual([changed, changed]);
        });
    }

    test("a collider keeps an existing LocalToWorld, added directly or through a command buffer", () => {
        const world = new World({platform: new MemoryPlatform()}), em = world.entityManager;
        const direct = em.createEntity("direct", [movedLocalToWorld()]);
        em.addComponent(direct, new SphereCollider());
        const buffered = commandBufferOf(world).createEntity("buffered", [new SphereCollider(), movedLocalToWorld()]);
        world.step();
        expect([worldPositionAt(world, direct), worldPositionAt(world, buffered)]).toEqual([KEPT_POSITION, KEPT_POSITION]);
    });
});
