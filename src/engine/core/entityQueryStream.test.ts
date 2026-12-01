import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "./world";
import type {Entity} from "./entity";
import type {EntityManager} from "./entityManager";
import {EntityQuery} from "./entityQuery";
import {BLOCK_SIZE} from "./entityArchetype";
import type {EntityArchetype} from "./entityArchetype";
import {Unchanged} from "./entityQueryStream";
import {getOwner} from "./ownership";
import {Position, Velocity} from "./coreTestFixtures";

const STAMPS_AHEAD = 1000;

let world: World;
let em: EntityManager;

beforeEach(() => {
    world = new World({platform: new MemoryPlatform()});
    em = world.entityManager;
});

describe("EntityQueryStream", () => {
    const spawn = (n: number) => Array.from({length: n}, (_, i) => {
        const e = em.createEntity();
        em.addComponent(e, new Position(i, i * 2));
        em.addComponent(e, new Velocity(i, 0));
        return e;
    });

    test("forEach yields one row per entity with the requested components", () => {
        spawn(3);
        const seen: number[] = [];
        new EntityQuery(world, [Position, Velocity])
            .stream({read: {p: Position, v: Velocity}})
            .forEach(({p, v}) => {
                expect(v).toBeDefined();
                seen.push(p.x);
            });
        expect(seen.sort((a, b) => a - b)).toEqual([0, 1, 2]);
    });

    test("includeEntity adds the entity to each row", () => {
        spawn(2);
        const entities: Entity[] = [];
        new EntityQuery(world, [Position])
            .stream({read: {p: Position}}, {includeEntity: true})
            .forEach(({entity}) => entities.push(entity));
        expect(entities.length).toBe(2);
        expect(entities.every(e => em.exists(e))).toBe(true);
    });

    test("a component in `read` that an archetype lacks EXCLUDES that archetype", () => {
        spawn(3);
        const plain = em.createEntity();
        em.addComponent(plain, new Position(99, 99));

        const q = new EntityQuery(world, [Position]);
        expect(q.enabledEntityCount()).toBe(4);

        let rows = 0;
        q.stream({read: {p: Position, v: Velocity}}).forEach(() => rows++);
        expect(rows).toBe(3);
    });

    test("the same component under `optional` INCLUDES it, as undefined", () => {
        spawn(3);
        const plain = em.createEntity();
        em.addComponent(plain, new Position(99, 99));

        const seen: (number | undefined)[] = [];
        new EntityQuery(world, [Position])
            .stream({read: {p: Position}, optional: {v: Velocity}})
            .forEach(({p, v}) => seen.push(v === undefined ? undefined : p.x));

        expect(seen.length).toBe(4);
        expect(seen.filter(s => s === undefined).length).toBe(1);
    });

    test("consume reuses one row object; forEach hands out fresh ones", () => {
        spawn(3);
        const q = new EntityQuery(world, [Position]);

        const consumed: object[] = [];
        q.stream({read: {p: Position}}).consume(row => consumed.push(row));
        expect(new Set(consumed).size).toBe(1);

        const each: object[] = [];
        q.stream({read: {p: Position}}).forEach(row => each.push(row));
        expect(new Set(each).size).toBe(3);
    });

    test("count matches the query's entity count", () => {
        spawn(4);
        expect(new EntityQuery(world, [Position]).stream({read: {p: Position}}).count()).toBe(4);
    });

    test("disabled entities are excluded unless includeDisabled", () => {
        const es = spawn(3);
        em.setEnabledState(es[0], false);

        const q = new EntityQuery(world, [Position]);
        expect(q.stream({read: {p: Position}}).count()).toBe(2);
        expect(q.stream({read: {p: Position}}, {includeDisabled: true}).count()).toBe(3);
    });

    test("writing through a streamed row marks the column updated", () => {
        spawn(2);
        const arch = world.archetypes.getOrCreate([Position.type(), Velocity.type()]) as EntityArchetype;
        const before = arch.getColumn(Position.type())!.lastChangeStamp;
        world.changeStamps.advance();

        new EntityQuery(world, [Position, Velocity])
            .stream({write: {p: Position}})
            .forEach(({p}) => {
                p.x = p.x + 1;
            });

        expect(arch.getColumn(Position.type())!.lastChangeStamp).toBeGreaterThan(before);
    });

    test("changes take the world's current stamp and a mark advances it", () => {
        const [e] = spawn(1);
        const column = getOwner(world, e)!.getColumn(Position.type())!;
        expect(column.lastChangeStamp).toBe(world.changeStamps.current);

        const mark = world.changeStamps.advance();
        expect(column.lastChangeStamp).toBeLessThan(mark);
        em.setComponent(e, new Position(5, 5));
        expect(column.lastChangeStamp).toBe(mark);
    });

    test("filterLastUpdated skips archetypes with no change since the given stamp", () => {
        spawn(2);
        const q = new EntityQuery(world, [Position]);

        const future = world.changeStamps.advance() + STAMPS_AHEAD;
        let rows = 0;
        q.stream({read: {p: Position}}, {filterLastUpdated: future}).forEach(() => rows++);
        expect(rows).toBe(0);

        rows = 0;
        q.stream({read: {p: Position}}, {filterLastUpdated: 0}).forEach(() => rows++);
        expect(rows).toBe(2);
    });

    test("structuralFilter 'additions' skips removals but not additions or edits", () => {
        spawn(4);
        const q = new EntityQuery(world, [Position]);
        const rowsSince = (t: number) => {
            let n = 0;
            q.stream({read: {p: Position}}, {filterLastUpdated: t, structuralFilter: "additions"}).forEach(() => n++);
            return n;
        };

        const victims = spawn(2);
        const mark = world.changeStamps.advance();
        expect(rowsSince(mark)).toBe(0);

        em.destroyEntity(victims[0]);
        expect(rowsSince(mark)).toBe(0);

        const added = em.createEntity();
        em.addComponent(added, new Position(1, 1));
        em.addComponent(added, new Velocity());
        expect(rowsSince(mark)).toBeGreaterThan(0);
    });

    test("a data edit still wakes a filtered stream", () => {
        spawn(3);
        const q = new EntityQuery(world, [Position]);
        const mark = world.changeStamps.advance();
        let n = 0;
        q.stream({read: {p: Position}}, {filterLastUpdated: mark}).forEach(() => n++);
        expect(n).toBe(0);

        q.stream({write: {p: Position}}).forEach(({p}) => {
            p.x = p.x + 1;
        });

        n = 0;
        q.stream({read: {p: Position}}, {filterLastUpdated: mark}).forEach(() => n++);
        expect(n).toBe(3);
    });

    test("returning Unchanged from every row skips the write stamp", () => {
        spawn(3);
        const q = new EntityQuery(world, [Position]);
        const mark = world.changeStamps.advance();

        q.stream({write: {p: Position}}).forEach(() => Unchanged);

        let n = 0;
        q.stream({read: {p: Position}}, {filterLastUpdated: mark}).forEach(() => n++);
        expect(n).toBe(0);
    });

    test("one row not returning false still stamps the whole column", () => {
        spawn(3);
        const q = new EntityQuery(world, [Position]);
        const mark = world.changeStamps.advance();

        let i = 0;
        q.stream({write: {p: Position}}).forEach(({p}) => {
            if (i++ !== 1) return Unchanged;
            p.x = p.x + 1;
        });

        let n = 0;
        q.stream({read: {p: Position}}, {filterLastUpdated: mark}).forEach(() => n++);
        expect(n).toBe(3);
    });

    test("a callback returning nothing counts as a write", () => {
        spawn(3);
        const q = new EntityQuery(world, [Position]);
        const mark = world.changeStamps.advance();

        q.stream({write: {p: Position}}).forEach(() => {});

        let n = 0;
        q.stream({read: {p: Position}}, {filterLastUpdated: mark}).forEach(() => n++);
        expect(n).toBe(3);
    });

    test("one arrival wakes only its block, not the whole archetype", () => {
        spawn(300);
        const q = new EntityQuery(world, [Position]);
        const mark = world.changeStamps.advance();

        const added = em.createEntity();
        em.addComponent(added, new Position(9, 9));
        em.addComponent(added, new Velocity());

        let n = 0;
        q.stream({read: {p: Position}}, {
            filterLastUpdated: mark,
            structuralFilter: "additions",
        }).forEach(() => n++);

        expect(n).toBeGreaterThan(0);
        expect(n).toBeLessThan(BLOCK_SIZE);
    });

    test("a write to one block does not wake the others", () => {
        spawn(300);
        const q = new EntityQuery(world, [Position]);
        const mark = world.changeStamps.advance();

        let i = 0;
        q.stream({write: {p: Position}}).forEach(({p}) => {
            if (i++ >= 5) return Unchanged;
            p.x = p.x + 1;
        });

        let n = 0;
        q.stream({read: {p: Position}}, {filterLastUpdated: mark}).forEach(() => n++);
        expect(n).toBe(BLOCK_SIZE);
    });

    test("a removal still forces a full pass for structural 'any' consumers", () => {
        const es = spawn(300);
        const q = new EntityQuery(world, [Position]);
        const mark = world.changeStamps.advance();

        em.destroyEntity(es[0]);

        let n = 0;
        q.stream({read: {p: Position}}, {filterLastUpdated: mark}).forEach(() => n++);
        expect(n).toBe(299);
    });

    test("a stream may be iterated more than once; each pass re-preps", () => {
        spawn(2);
        const s = new EntityQuery(world, [Position]).stream({read: {p: Position}});
        let first = 0, second = 0;
        s.forEach(() => first++);
        s.forEach(() => second++);
        expect(first).toBe(2);
        expect(second).toBe(2);
    });
});
