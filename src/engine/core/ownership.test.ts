import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "./world";
import {entityGenerationOf, entityIndexOf} from "./entity";
import {getEntityName} from "./ownership";
import type {EntityManager} from "./entityManager";
import {EntityQuery} from "./entityQuery";
import {Position} from "./coreTestFixtures";

let world: World;
let em: EntityManager;

beforeEach(() => {
    world = new World({platform: new MemoryPlatform()});
    em = world.entityManager;
});

describe("Entity handles: generation counters", () => {
    test("a destroyed entity's handle goes stale and is rejected", () => {
        const e = em.createEntity("victim");
        em.addComponent(e, new Position(7, 8));
        expect(em.exists(e)).toBe(true);

        em.destroyEntity(e);
        expect(em.exists(e)).toBe(false);
        expect(em.getComponent(e, Position)).toBe(undefined);
    });

    test("a recycled slot does not resurrect the stale handle", () => {
        const stale = em.createEntity("first");
        em.addComponent(stale, new Position(1, 1));
        em.destroyEntity(stale);

        const fresh = em.createEntity("second");
        em.addComponent(fresh, new Position(2, 2));

        expect(entityIndexOf(fresh)).toBe(entityIndexOf(stale));
        expect(fresh === stale).toBe(false);
        expect(entityGenerationOf(fresh)).toBe(entityGenerationOf(stale) + 1);

        expect(em.exists(stale)).toBe(false);
        expect(em.getComponent(stale, Position)).toBe(undefined);
        expect(em.getComponent<Position>(fresh, Position)!.x).toBe(2);
    });

    test("destroying via a stale handle is a no-op for the new occupant", () => {
        const stale = em.createEntity();
        em.destroyEntity(stale);
        const fresh = em.createEntity();
        em.destroyEntity(stale);
        expect(em.exists(fresh)).toBe(true);
    });

    test("debug names live in the registry and die with the entity", () => {
        const e = em.createEntity("named");
        expect(getEntityName(e)).toBe("named");
        em.destroyEntity(e);
        expect(getEntityName(e)).toBe(undefined);
    });

    test("destroyQuery retires every matching handle", () => {
        const a = em.createEntity();
        const b = em.createEntity();
        em.addComponent(a, new Position());
        em.addComponent(b, new Position());
        const q = new EntityQuery(world, [Position]);
        em.destroyQuery(q as never);
        expect(em.exists(a)).toBe(false);
        expect(em.exists(b)).toBe(false);
        expect(q.enabledEntityCount()).toBe(0);
    });
});
