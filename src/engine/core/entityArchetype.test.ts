import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "./world";
import type {EntityManager} from "./entityManager";
import type {EntityArchetype} from "./entityArchetype";
import {Position, Velocity} from "./coreTestFixtures";

let world: World;
let em: EntityManager;

beforeEach(() => {
    world = new World({platform: new MemoryPlatform()});
    em = world.entityManager;
});

describe("EntityArchetype: storage invariants", () => {
    test("enabledEntityCount counts enabled only; entityCountIncludingDisabled counts all", () => {
        const es = Array.from({length: 5}, () => {
            const e = em.createEntity();
            em.addComponent(e, new Position());
            return e;
        });
        const arch = world.archetypes.getOrCreate([Position.type()]) as EntityArchetype;
        expect(arch.enabledEntityCount).toBe(5);
        expect(arch.entityCountIncludingDisabled).toBe(5);

        em.setEnabledState(es[1], false);
        em.setEnabledState(es[3], false);
        expect(arch.enabledEntityCount).toBe(3);
        expect(arch.entityCountIncludingDisabled).toBe(5);
    });

    test("removal keeps the store dense and other entities intact", () => {
        const es = Array.from({length: 4}, (_, i) => {
            const e = em.createEntity();
            em.addComponent(e, new Position(i, i));
            return e;
        });
        em.destroyEntity(es[1]);

        const arch = world.archetypes.getOrCreate([Position.type()]) as EntityArchetype;
        expect(arch.entityCountIncludingDisabled).toBe(3);
        for (const keep of [es[0], es[2], es[3]]) {
            expect(em.exists(keep)).toBe(true);
            expect(em.getComponent<Position>(keep, Position)).toBeDefined();
        }
    });

    test("archetype identity does not depend on component order", () => {
        const a = world.archetypes.getOrCreate([Position.type(), Velocity.type()]);
        const b = world.archetypes.getOrCreate([Velocity.type(), Position.type()]);
        expect(a).toBe(b);
    });

    test("a constructor and its token resolve to the SAME archetype", () => {
        const e = em.createEntity();
        em.addComponent(e, new Position(1, 2));

        const byToken = world.archetypes.getOrCreate([Position.type()]) as EntityArchetype;
        const byCtor = world.archetypes.getOrCreate([Position]) as EntityArchetype;
        expect(byCtor).toBe(byToken);
        expect(byCtor.entityCountIncludingDisabled).toBe(1);
    });
});
