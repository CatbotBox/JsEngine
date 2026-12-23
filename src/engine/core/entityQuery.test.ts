import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "./world";
import type {EntityManager} from "./entityManager";
import {EntityQuery} from "./entityQuery";
import {getOwner} from "./ownership";
import {INCLUDING_DISABLED} from "./entityStreamOptions";
import {System} from "./system";
import {DISABLED, ENABLED, Position, STEP_MS, Tag, Velocity} from "./coreTestFixtures";

let world: World;
let em: EntityManager;

beforeEach(() => {
    world = new World({platform: new MemoryPlatform()});
    em = world.entityManager;
});

describe("EntityQuery", () => {
    test("matches every included and no excluded type, also in archetypes made later", () => {
        const queries = [
            new EntityQuery(world, [Position]),
            new EntityQuery(world, [Position, Velocity]),
            new EntityQuery(world, [Position], [Tag]),
        ];
        const counts = () => queries.map(query => query.enabledEntityCount());
        expect(counts()).toEqual([0, 0, 0]);
        em.createEntity("still", [new Position()]);
        em.createEntity("moving", [new Position(), new Velocity()]);
        em.createEntity("tagged", [new Position(), new Tag()]);
        em.createEntity("other", [new Velocity()]);
        expect(counts()).toEqual([3, 1, 2]);
        expect(new EntityQuery(world, [Position], [Tag]).enabledEntityCount()).toBe(2);
    });

    test("getSingleton and tryGetSingleton give the only match; without exactly one the first throws and the second gives undefined", () => {
        const query = new EntityQuery(world, [Position]);
        const expectNone = (message: string) => {
            expect(query.tryGetSingleton({p: Position})).toBeUndefined();
            expect(() => query.getSingleton({p: Position})).toThrow(message);
        };
        expectNone("No entity");
        em.createEntity("only", [new Position(1)]);
        expect([query.getSingleton({p: Position}).p.x, query.tryGetSingleton({p: Position})!.p.x]).toEqual([1, 1]);
        const second = em.createEntity("second", [new Position(2)]);
        expectNone("More than 1");
        em.addComponent(second, new Velocity());
        expectNone("More than 1");
    });

    test("firstEntity gives the entity iteration visits first, passing over disabled ones unless asked to include them", () => {
        const q = new EntityQuery(world, [Position], [Tag]);
        expect(q.firstEntity()).toBeUndefined();
        const hidden = em.createEntity("hidden", [new Position()]);
        em.setEnabledState(hidden, DISABLED);
        em.createEntity("tagged", [new Position(), new Tag()]);
        expect([q.firstEntity(), q.firstEntity(INCLUDING_DISABLED)]).toEqual([undefined, hidden]);
        const shown = em.createEntity("shown", [new Position()]);
        const moving = em.createEntity("moving", [new Position(), new Velocity()]);
        const [firstIterated] = q;
        expect([q.firstEntity(), q.firstEntity(INCLUDING_DISABLED), firstIterated]).toEqual([shown, shown, shown]);
        em.destroyEntity(shown);
        expect([q.firstEntity(), q.firstEntity(INCLUDING_DISABLED)]).toEqual([moving, hidden]);
    });

    test("a query followed for occupancy agrees with a fresh one when whole queries are disabled, enabled and destroyed", () => {
        const followed = new EntityQuery(world, [Position]);
        const occupancy = () => [followed.hasEntity(), new EntityQuery(world, [Position]).hasEntity()];
        const all = new EntityQuery(world, [Position]) as never;
        em.createEntity("still", [new Position()]);
        const moving = em.createEntity("moving", [new Position(), new Velocity()]);
        followed.track();
        followed.track();
        em.setEnabledState(moving, DISABLED);
        expect(occupancy()).toEqual([true, true]);
        em.setEnabledStateForQuery(all, DISABLED);
        expect(occupancy()).toEqual([false, false]);
        em.setEnabledStateForQuery(all, ENABLED);
        expect(occupancy()).toEqual([true, true]);
        em.destroyQuery(all);
        expect(occupancy()).toEqual([false, false]);
    });
});

describe("setEnabledStateForQuery", () => {
    test("marks entities as changed only when it switches one of them", () => {
        const positions = new EntityQuery(world, [Position]);
        em.createEntity("still", [new Position()]);
        const switches = (enabled: boolean) => {
            const since = world.changeStamps.advance();
            em.setEnabledStateForQuery(positions as never, enabled);
            return positions.stream({read: {position: Position}}, {filterLastUpdated: since, includeDisabled: true}).hasAny();
        };
        expect([switches(ENABLED), switches(DISABLED), switches(DISABLED), switches(ENABLED)]).toEqual([false, true, false, true]);
    });
});

describe("EntityQuery disposal", () => {
    test("a removed system's queries leave no listeners on the world", () => {
        const listeners = () => [
            world.archetypes.onCreateArchetype.listenerCount,
            world.archetypes.onPruneArchetype.listenerCount,
            getOwner(world, moving)!.occupancyWatcherCount,
        ];
        const ownerCtor = class extends System {
            private readonly positions = this.createEntityQuery([Position]);

            protected override onCreate(): void {
                this.positions.hasEntity();
                this.requireAnyForUpdate([Velocity]);
                this.requireAllForUpdate(this.createEntityQuery([Tag]));
            }

            onUpdate() {
            }
        };
        const moving = em.createEntity("v", [new Velocity()]);
        const atStart = listeners();
        world.createSystem(ownerCtor);
        world.step(STEP_MS);
        expect(listeners()).not.toEqual(atStart);
        world.removeSystem(ownerCtor);
        expect(listeners()).toEqual(atStart);
    });

    test("using a disposed query throws an error naming its included and excluded types; disposing twice is fine", () => {
        const bound = new EntityQuery(world, [Position, Velocity], [Tag]);
        bound.hasEntity();
        const unbound = new EntityQuery(world, [Velocity], [Position]);
        for (const query of [bound, bound, unbound]) query.dispose();

        expect(() => bound.hasEntity()).toThrow("include [Position, Velocity], exclude [Tag]");
        expect(() => bound.stream({read: {p: Position}}).count()).toThrow("Position, Velocity");
        expect(() => [...bound]).toThrow("Position, Velocity");
        expect(() => unbound.enabledEntityCount()).toThrow("include [Velocity], exclude [Position]");
    });
});
