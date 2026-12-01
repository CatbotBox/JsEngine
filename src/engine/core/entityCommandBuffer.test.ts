import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "./world";
import type {EntityManager} from "./entityManager";
import {EntityQuery} from "./entityQuery";
import {ComponentType} from "./componentType";
import {EntityCommandBufferSystem} from "./entityCommandBufferSystem";
import {DISABLED, ENABLED, Position, Tag, Velocity} from "./coreTestFixtures";

let world: World;
let em: EntityManager;

beforeEach(() => {
    world = new World({platform: new MemoryPlatform()});
    em = world.entityManager;
});

describe("EntityCommandBuffer", () => {
    test("structural changes are deferred until playback", () => {
        const cbSystem = world.getOrCreateSystem(EntityCommandBufferSystem);
        const cb = cbSystem.getEntityCommandBuffer();

        const e = cb.createEntity("deferred");
        cb.addComponent(e, new Position(1, 2));

        expect(new EntityQuery(world, [Position]).enabledEntityCount()).toBe(0);

        cbSystem.update();
        expect(new EntityQuery(world, [Position]).enabledEntityCount()).toBe(1);
        expect(em.getComponent<Position>(e, Position)!.x).toBe(1);
    });

    test("commands for an entity destroyed before playback are dropped", () => {
        const cbSystem = world.getOrCreateSystem(EntityCommandBufferSystem);
        const cb = cbSystem.getEntityCommandBuffer();
        const gone = em.createEntity("gone", [new Position()]);
        const kept = em.createEntity("kept", [new Position()]);
        em.setEnabledState(kept, DISABLED);
        cb.setEnabledState(gone, ENABLED);
        cb.addComponent(gone, new Tag());
        cb.setEnabledState(kept, ENABLED);
        em.destroyEntity(gone);

        cbSystem.update();
        expect(em.exists(gone)).toBe(false);
        expect(em.isEnabled(kept)).toBe(true);
    });

    test("hasPendingWrite reports a queued add or set of a type until a removal or playback clears it", () => {
        const cbSystem = world.getOrCreateSystem(EntityCommandBufferSystem);
        const cb = cbSystem.getEntityCommandBuffer();
        const added = em.createEntity("added", [new Position()]);
        const replaced = em.createEntity("replaced", [new Position()]);
        cb.addComponent(added, new Velocity());
        cb.setComponent(replaced, new Position(1, 2));

        expect(cb.hasPendingWrite(added, Velocity)).toBe(true);
        expect(cb.hasPendingWrite(added, ComponentType.of(Velocity))).toBe(true);
        expect(cb.hasPendingWrite(replaced, Position)).toBe(true);
        expect(cb.hasPendingWrite(added, Position)).toBe(false);
        expect(cb.hasPendingWrite(replaced, Velocity)).toBe(false);

        cb.removeComponent(added, Velocity);
        expect(cb.hasPendingWrite(added, Velocity)).toBe(false);

        cbSystem.update();
        expect(cb.hasPendingWrite(replaced, Position)).toBe(false);
        expect(em.getComponent<Position>(replaced, Position)!.x).toBe(1);
    });
});
