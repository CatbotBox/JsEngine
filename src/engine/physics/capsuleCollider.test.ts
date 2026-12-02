import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {EntityQuery} from "../core/entityQuery";
import {World} from "../core/world";
import {LocalToWorld} from "../translation/localToWorld";
import {CAPSULE_HALF_HEIGHT, CAPSULE_RADIUS, CapsuleCollider} from "./capsuleCollider";
import {PhysicsBody} from "./physicsBody";

const DEFAULT_UNITS = 0.5;
const RADIUS_UNITS = 0.75, HALF_HEIGHT_UNITS = 2;
const CHANGED_RADIUS_UNITS = 1.25, CHANGED_HALF_HEIGHT_UNITS = 3;

function newWorld(): World {
    return new World({platform: new MemoryPlatform()});
}

function columnValues(world: World): number[][] {
    const values: number[][] = [];
    new EntityQuery(world, [CapsuleCollider]).stream({read: {capsule: CapsuleCollider}}).consumeSpans(({start, end, cols}) => {
        const column = cols.capsule!;
        for (let i = start; i < end; i++) {
            const row = i * CapsuleCollider.f32Width;
            values.push([column[row + CAPSULE_RADIUS], column[row + CAPSULE_HALF_HEIGHT]]);
        }
    });
    return values;
}

describe("CapsuleCollider", () => {
    test("defaults to radius and half height 0.5, so it is two units tall", () => {
        const capsule = new CapsuleCollider();
        expect([capsule.radiusUnits, capsule.halfHeightUnits]).toEqual([DEFAULT_UNITS, DEFAULT_UNITS]);
    });

    test("adds LocalToWorld to an entity that lacks one", () => {
        const world = newWorld();
        const entity = world.entityManager.createEntity("capsule", [new CapsuleCollider()]);
        expect(world.entityManager.hasComponent(entity, LocalToWorld)).toBe(true);
    });

    test("keeps radius and half height in the archetype's float column, across an archetype move", () => {
        const world = newWorld(), em = world.entityManager;
        const entity = em.createEntity("capsule", [new CapsuleCollider(RADIUS_UNITS, HALF_HEIGHT_UNITS)]);
        expect(columnValues(world)).toEqual([[RADIUS_UNITS, HALF_HEIGHT_UNITS]]);
        const capsule = em.getComponent<CapsuleCollider>(entity, CapsuleCollider)!;
        capsule.radiusUnits = CHANGED_RADIUS_UNITS;
        capsule.halfHeightUnits = CHANGED_HALF_HEIGHT_UNITS;
        em.addComponent(entity, new PhysicsBody());
        expect(columnValues(world)).toEqual([[CHANGED_RADIUS_UNITS, CHANGED_HALF_HEIGHT_UNITS]]);
        const moved = em.getComponent<CapsuleCollider>(entity, CapsuleCollider)!;
        expect([moved.radiusUnits, moved.halfHeightUnits]).toEqual([CHANGED_RADIUS_UNITS, CHANGED_HALF_HEIGHT_UNITS]);
    });
});
