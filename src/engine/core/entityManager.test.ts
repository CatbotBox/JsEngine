import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "./world";
import {entityGenerationOf, entityIndexOf} from "./entity";
import type {EntityManager} from "./entityManager";
import {Position} from "./coreTestFixtures";

let em: EntityManager;

beforeEach(() => {
    em = new World({platform: new MemoryPlatform()}).entityManager;
});

describe("entity handles", () => {
    test("a destroyed entity's handle stays dead when a new entity takes its slot, and destroying it again leaves the new one alone", () => {
        const stale = em.createEntity("first", [new Position(1)]);
        em.destroyEntity(stale);
        expect([em.exists(stale), em.nameOf(stale), em.getComponent(stale, Position)]).toEqual([false, undefined, undefined]);

        const fresh = em.createEntity("second", [new Position(2)]);
        em.destroyEntity(stale);

        expect([entityIndexOf(fresh), entityGenerationOf(fresh)]).toEqual([entityIndexOf(stale), entityGenerationOf(stale) + 1]);
        expect([em.exists(stale), em.nameOf(stale), em.getComponent(stale, Position)]).toEqual([false, undefined, undefined]);
        expect([em.exists(fresh), em.nameOf(fresh), em.getComponent<Position>(fresh, Position)!.x]).toEqual([true, "second", 2]);
    });

    test("replacing a component the entity lacks throws", () => {
        expect(() => em.setComponent(em.createEntity(), new Position())).toThrow("doesnt exist on entity");
    });
});
