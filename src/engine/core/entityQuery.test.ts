import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "./world";
import {Component} from "./component";
import type {ComponentCtor} from "./component";
import type {EntityManager} from "./entityManager";
import {EntityQuery} from "./entityQuery";
import {NO_SOURCE_COLUMN} from "./entityArchetype";
import type {EntityArchetype, OccupancyWatcher} from "./entityArchetype";
import {ComponentType} from "./componentType";
import {getOwner} from "./ownership";
import {EntityCommandBufferSystem} from "./entityCommandBufferSystem";
import {INCLUDING_DISABLED} from "./entityStreamOptions";
import {System} from "./system";
import {DISABLED, ENABLED, Position, STEP_MS, Tag, Velocity} from "./coreTestFixtures";

class Watched extends Component {
}

let world: World;
let em: EntityManager;

beforeEach(() => {
    world = new World({platform: new MemoryPlatform()});
    em = world.entityManager;
});

describe("EntityQuery", () => {
    test("matches archetypes containing all required components", () => {
        const withBoth = em.createEntity();
        em.addComponent(withBoth, new Position());
        em.addComponent(withBoth, new Velocity());

        const withOne = em.createEntity();
        em.addComponent(withOne, new Position());

        expect(new EntityQuery(world, [Position]).enabledEntityCount()).toBe(2);
        expect(new EntityQuery(world, [Position, Velocity]).enabledEntityCount()).toBe(1);
        expect(new EntityQuery(world, [Tag]).enabledEntityCount()).toBe(0);
    });

    test("picks up archetypes created after the query was built", () => {
        const q = new EntityQuery(world, [Position]);
        expect(q.enabledEntityCount()).toBe(0);

        const e = em.createEntity();
        em.addComponent(e, new Position());
        expect(q.enabledEntityCount()).toBe(1);
    });

    test("excludes archetypes carrying a blacklisted component", () => {
        const plain = em.createEntity();
        em.addComponent(plain, new Position());
        const tagged = em.createEntity();
        em.addComponent(tagged, new Position());
        em.addComponent(tagged, new Tag());

        expect(new EntityQuery(world, [Position], [Tag]).enabledEntityCount()).toBe(1);
    });

    test("tryGetSingleton returns undefined unless exactly one matches", () => {
        const q = new EntityQuery(world, [Position]);
        expect(q.tryGetSingleton({p: Position})).toBeUndefined();

        const a = em.createEntity();
        em.addComponent(a, new Position(1, 1));
        expect(q.tryGetSingleton({p: Position})).toBeDefined();

        const b = em.createEntity();
        em.addComponent(b, new Position(2, 2));
        expect(q.tryGetSingleton({p: Position})).toBeUndefined();
    });

    test("getSingleton throws where tryGetSingleton returns undefined", () => {
        const q = new EntityQuery(world, [Position]);
        expect(() => q.getSingleton({p: Position})).toThrow();

        const a = em.createEntity();
        em.addComponent(a, new Position(1, 1));
        expect(q.getSingleton({p: Position}).p.x).toBe(1);

        const b = em.createEntity();
        em.addComponent(b, new Position(2, 2));
        expect(() => q.getSingleton({p: Position})).toThrow();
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
});

function archetypeProbe(askedTypes: ComponentType[]): EntityArchetype {
    const columnIndexOf = (token: ComponentType) => {
        askedTypes.push(token);
        return NO_SOURCE_COLUMN;
    };
    return {columnIndexOf} as unknown as EntityArchetype;
}

describe("EntityQuery disposal", () => {
    test("the archetype map's listener counts return to their start after systems owning bound queries come and go", () => {
        const archetypes = world.archetypes;
        const createListenersAtStart = archetypes.onCreateArchetype.listenerCount;
        const pruneListenersAtStart = archetypes.onPruneArchetype.listenerCount;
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
        const ownedQueryCount = 3;

        em.createEntity("v", [new Velocity()]);
        world.createSystem(ownerCtor);
        world.step(STEP_MS);
        expect(archetypes.onCreateArchetype.listenerCount).toBe(createListenersAtStart + ownedQueryCount);
        expect(archetypes.onPruneArchetype.listenerCount).toBe(pruneListenersAtStart + ownedQueryCount);

        world.removeSystem(ownerCtor);
        expect(archetypes.onCreateArchetype.listenerCount).toBe(createListenersAtStart);
        expect(archetypes.onPruneArchetype.listenerCount).toBe(pruneListenersAtStart);
    });

    test("a destroyed system's query ignores archetypes created afterwards", () => {
        const watchedType = ComponentType.of(Watched);
        const ownerCtor = class extends System {
            private readonly watched = this.createEntityQuery([Watched]);

            protected override onCreate(): void {
                this.watched.hasEntity();
            }

            onUpdate() {
            }
        };
        const askedTypes: ComponentType[] = [];
        world.createSystem(ownerCtor);
        world.archetypes.onCreateArchetype.invoke(archetypeProbe(askedTypes));
        expect(askedTypes.includes(watchedType)).toBe(true);

        askedTypes.length = 0;
        world.removeSystem(ownerCtor);
        world.archetypes.onCreateArchetype.invoke(archetypeProbe(askedTypes));
        world.archetypes.getOrCreate([Watched, Position]);
        expect(askedTypes.includes(watchedType)).toBe(false);
    });

    test("using a disposed query throws an error naming its included and excluded types; dispose is idempotent", () => {
        em.createEntity("p", [new Position()]);
        const listenersAtStart = world.archetypes.onCreateArchetype.listenerCount;
        const bound = new EntityQuery(world, [Position, Velocity], [Tag]);
        bound.hasEntity();
        const unbound = new EntityQuery(world, [Velocity], [Position]);

        bound.dispose();
        bound.dispose();
        unbound.dispose();

        expect(world.archetypes.onCreateArchetype.listenerCount).toBe(listenersAtStart);
        expect(() => bound.hasEntity()).toThrow(/include \[Position, Velocity\], exclude \[Tag\]/);
        expect(() => bound.stream({read: {p: Position}}).count()).toThrow(/Position, Velocity/);
        expect(() => [...bound]).toThrow(/Position, Velocity/);
        expect(() => unbound.enabledEntityCount()).toThrow(/include \[Velocity\], exclude \[Position\]/);
    });
});

const MANY_ENTITIES = 10_000;

class OccupancyRecorder implements OccupancyWatcher {
    public readonly changes: boolean[] = [];

    public onOccupancyChanged(occupied: boolean): void {
        this.changes.push(occupied);
    }
}

class TrackedAgainstWalk {
    public readonly tracked: EntityQuery<readonly ComponentCtor<Component>[], readonly ComponentCtor<Component>[]>;
    public readonly walked: EntityQuery<readonly ComponentCtor<Component>[], readonly ComponentCtor<Component>[]>;

    public constructor(include: readonly ComponentCtor<Component>[], exclude: readonly ComponentCtor<Component>[] = []) {
        this.tracked = new EntityQuery(world, include, exclude);
        this.tracked.track();
        this.walked = new EntityQuery(world, include, exclude);
    }

    public expectHasEntity(expected: boolean): void {
        expect(this.walked.hasEntity()).toBe(expected);
        expect(this.tracked.hasEntity()).toBe(expected);
    }
}

describe("EntityQuery tracking", () => {
    test("a tracked query agrees with a walk across component adds and removes into archetypes made after tracking", () => {
        const positions = new TrackedAgainstWalk([Position], [Tag]);
        positions.expectHasEntity(false);
        const e = em.createEntity("e");
        positions.expectHasEntity(false);

        em.addComponent(e, new Position());
        positions.expectHasEntity(true);
        em.addComponent(e, new Velocity());
        positions.expectHasEntity(true);
        em.addComponent(e, new Tag());
        positions.expectHasEntity(false);
        em.removeComponent(e, Tag);
        positions.expectHasEntity(true);
        em.removeComponent(e, Position);
        positions.expectHasEntity(false);
        expect(world.archetypes.getOrCreate([Position, Velocity]).occupancyWatcherCount).toBe(1);
    });

    test("a tracked query agrees with a walk across enabling and disabling single entities and whole archetypes", () => {
        const positions = new TrackedAgainstWalk([Position]);
        const a = em.createEntity("a", [new Position()]);
        const b = em.createEntity("b", [new Position(), new Velocity()]);
        positions.expectHasEntity(true);

        em.setEnabledState(a, DISABLED);
        positions.expectHasEntity(true);
        em.setEnabledState(b, DISABLED);
        positions.expectHasEntity(false);
        em.setEnabledState(b, ENABLED);
        positions.expectHasEntity(true);
        em.setEnabledStateForQuery(positions.walked as never, DISABLED);
        positions.expectHasEntity(false);
        em.setEnabledStateForQuery(positions.walked as never, ENABLED);
        positions.expectHasEntity(true);
    });

    test("a tracked query agrees with a walk when the last entity is destroyed and when its archetypes are emptied at once", () => {
        const positions = new TrackedAgainstWalk([Position]);
        const a = em.createEntity("a", [new Position()]);
        const b = em.createEntity("b", [new Position()]);
        em.destroyEntity(a);
        positions.expectHasEntity(true);
        em.destroyEntity(b);
        positions.expectHasEntity(false);

        em.createEntity("c", [new Position()]);
        em.createEntity("d", [new Position(), new Velocity()]);
        em.setEnabledState(em.createEntity("e", [new Position()]), DISABLED);
        positions.expectHasEntity(true);
        em.destroyQuery(positions.walked as never);
        positions.expectHasEntity(false);
    });

    test("a tracked query agrees with a walk across command buffer playback and batch creation", () => {
        const positions = new TrackedAgainstWalk([Position], [Tag]);
        const cbSystem = world.getOrCreateSystem(EntityCommandBufferSystem);
        const cb = cbSystem.getEntityCommandBuffer();
        const recorded = cb.createEntity("recorded", [new Position(), new Velocity()]);
        positions.expectHasEntity(false);
        cbSystem.update();
        positions.expectHasEntity(true);

        cb.addComponent(recorded, new Tag());
        cbSystem.update();
        positions.expectHasEntity(false);

        const disabledOnArrival = cb.createEntity("disabledOnArrival", [new Position()]);
        cb.setEnabledState(disabledOnArrival, DISABLED);
        cbSystem.update();
        positions.expectHasEntity(false);

        const batched = em.createEntity("batched", [new Position(), new Velocity()]);
        positions.expectHasEntity(true);
        em.addComponents(batched, [new Tag(), new Watched()]);
        positions.expectHasEntity(false);

        cb.removeComponent(batched, Tag);
        cbSystem.update();
        positions.expectHasEntity(true);
        cb.destroyEntity(batched);
        cbSystem.update();
        positions.expectHasEntity(false);
    });

    test("pruning an empty matching archetype drops its watcher and keeps the count right", () => {
        const positions = new TrackedAgainstWalk([Position]);
        const kept = em.createEntity("kept", [new Position()]);
        const leaving = em.createEntity("leaving", [new Position(), new Velocity()]);
        const emptied = getOwner(world, leaving)!;
        em.destroyEntity(leaving);
        expect(emptied.occupancyWatcherCount).toBe(1);

        expect(world.archetypes.prune()).toBeGreaterThan(0);
        expect(emptied.occupancyWatcherCount).toBe(0);
        positions.expectHasEntity(true);
        em.destroyEntity(kept);
        positions.expectHasEntity(false);

        em.createEntity("again", [new Position(), new Velocity()]);
        positions.expectHasEntity(true);
    });

    test("calling track twice registers one watcher per archetype", () => {
        const e = em.createEntity("e", [new Position()]);
        const query = new EntityQuery(world, [Position]);
        query.track();
        query.track();

        expect(getOwner(world, e)!.occupancyWatcherCount).toBe(1);
        em.destroyEntity(e);
        expect(query.hasEntity()).toBe(false);
    });

    test("dispose removes the query's archetype watchers and drops its own watchers", () => {
        const e = em.createEntity("e", [new Position()]);
        const archetype = getOwner(world, e)!;
        const query = new EntityQuery(world, [Position]);
        const recorder = new OccupancyRecorder();
        query.addOccupancyWatcher(recorder);
        expect(archetype.occupancyWatcherCount).toBe(1);

        query.dispose();
        em.setEnabledState(e, DISABLED);

        expect(archetype.occupancyWatcherCount).toBe(0);
        expect(recorder.changes).toEqual([]);
        expect(() => query.hasEntity()).toThrow(/Position/);
    });

    test("query and archetype watchers hear exactly the zero crossings while many entities move one by one", () => {
        const query = new EntityQuery(world, [Position], [Tag]);
        const queryRecorder = new OccupancyRecorder();
        query.addOccupancyWatcher(queryRecorder);
        const entities = Array.from({length: MANY_ENTITIES}, (_, i) => em.createEntity(undefined, [new Position(i)]));
        const plain = getOwner(world, entities[0])!;
        const plainRecorder = new OccupancyRecorder();
        plain.addOccupancyWatcher(plainRecorder);
        expect(queryRecorder.changes).toEqual([true]);

        for (const e of entities) em.addComponent(e, new Velocity());
        for (const e of entities) em.removeComponent(e, Velocity);
        expect(queryRecorder.changes).toEqual([true]);
        expect(plainRecorder.changes).toEqual([false, true]);

        for (const e of entities) em.addComponent(e, new Tag());
        for (const e of entities) em.removeComponent(e, Tag);
        expect(queryRecorder.changes).toEqual([true, false, true]);

        for (const e of entities) em.setEnabledState(e, DISABLED);
        em.setEnabledStateForQuery(query as never, ENABLED);
        expect(queryRecorder.changes).toEqual([true, false, true, false, true]);
        expect(plainRecorder.changes).toEqual([false, true, false, true, false, true]);

        query.removeOccupancyWatcher(queryRecorder);
        for (const e of entities) em.destroyEntity(e);
        expect(queryRecorder.changes).toEqual([true, false, true, false, true]);
        expect(query.hasEntity()).toBe(false);
    });

    test("a system's requirement queries are tracked from onCreate and gate its update", () => {
        let updates = 0;
        const requirerCtor = class extends System {
            private readonly positions = this.createEntityQuery([Position]);

            protected override onCreate(): void {
                this.requireAnyForUpdate(this.positions);
                this.requireAllForUpdate([Velocity]);
            }

            onUpdate() {
                updates++;
            }
        };
        world.createSystem(requirerCtor);
        const both = world.archetypes.getOrCreate([Position, Velocity]);
        expect(both.occupancyWatcherCount).toBe(2);

        world.step(STEP_MS);
        const e = em.createEntity("e", [new Position()]);
        world.step(STEP_MS);
        expect(updates).toBe(0);
        em.addComponent(e, new Velocity());
        world.step(STEP_MS);
        expect(updates).toBe(1);
        em.setEnabledState(e, DISABLED);
        world.step(STEP_MS);
        expect(updates).toBe(1);

        world.removeSystem(requirerCtor);
        expect(both.occupancyWatcherCount).toBe(0);
    });
});
