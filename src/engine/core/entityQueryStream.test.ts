import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "./world";
import type {Entity} from "./entity";
import type {EntityManager} from "./entityManager";
import {EntityCommandBuffer} from "./entityCommandBuffer";
import {EntityQuery} from "./entityQuery";
import {BLOCK_SIZE} from "./componentStore";
import {Unchanged} from "./entityQueryStream";
import {DISABLED, ENABLED, Position, rowsChangedSince, Tag, Velocity} from "./coreTestFixtures";

const SEVERAL_BLOCKS = 300;
const MANY_BLOCKS = 20;
const ADDITIONS = {structuralFilter: "additions"} as const;

let world: World;
let em: EntityManager;
let positions: EntityQuery<[typeof Position]>;

beforeEach(() => {
    world = new World({platform: new MemoryPlatform()});
    em = world.entityManager;
    positions = new EntityQuery(world, [Position]);
});

function spawn(count: number): Entity[] {
    return Array.from({length: count}, (_, i) => em.createEntity(undefined, [new Position(i), new Velocity(i)]));
}

describe("EntityQueryStream rows", () => {
    test("a row holds the entity when asked and its components; a missing read component leaves the archetype out, a missing optional one is undefined", () => {
        const [first, second] = spawn(2);
        const still = em.createEntity("still", [new Position(9)]);
        const rows: unknown[] = [];
        positions.stream({read: {p: Position}, optional: {v: Velocity}}, {includeEntity: true}).forEach(({entity, p, v}) => rows.push([entity, p.x, v?.dx]));
        expect(rows).toEqual([[first, 0, 0], [second, 1, 1], [still, 9, undefined]]);

        const moving: number[] = [];
        positions.stream({read: {p: Position, v: Velocity}}).forEach(({p}) => moving.push(p.x));
        expect(moving).toEqual([0, 1]);
    });

    test("disabled entities are left out unless included, by rows and by count, and a stream can be walked again", () => {
        em.setEnabledState(spawn(3)[0], DISABLED);
        for (const [includeDisabled, expected] of [[false, 2], [true, 3]] as const) {
            const stream = positions.stream({read: {p: Position}}, {includeDisabled});
            for (let walk = 0; walk < 2; walk++) {
                let rows = 0;
                stream.forEach(() => rows++);
                expect([rows, stream.count(), stream.hasAny()]).toEqual([expected, expected, true]);
            }
        }
    });

    test("consume reuses one row object; forEach hands out fresh ones", () => {
        spawn(3);
        const consumed = new Set<object>(), each = new Set<object>();
        positions.stream({read: {p: Position}}).consume(row => consumed.add(row));
        positions.stream({read: {p: Position}}).forEach(row => each.add(row));
        expect([consumed.size, each.size]).toEqual([1, 3]);
    });
});

describe("EntityQueryStream over empty archetypes", () => {
    test("an archetype that empties and fills again is streamed, whatever archetypes around it are empty", () => {
        const extras = [[], [new Velocity()], [new Tag()], [new Velocity(), new Tag()]];
        const entities = extras.map(extra => em.createEntity(undefined, [new Position(), ...extra]));
        const streamed = () => {
            const found: Entity[] = [];
            positions.stream({read: {p: Position}}, {includeEntity: true}).forEach(({entity}) => found.push(entity));
            return found;
        };
        for (const index of extras.keys()) {
            em.destroyEntity(entities[index]);
            expect(streamed()).toEqual(entities.filter((_, other) => other !== index));
            entities[index] = em.createEntity(undefined, [new Position(), ...extras[index]]);
            expect(streamed()).toEqual(entities);
        }
    });
});

describe("EntityQueryStream change filters", () => {
    test("a write stream wakes a filter unless every row returns Unchanged", () => {
        const all = spawn(3);
        const outcomes: readonly (readonly [string, (p: Position) => unknown, readonly Entity[]])[] = [
            ["every row unchanged", () => Unchanged, []],
            ["one row written", p => p.x === 1 ? undefined : Unchanged, all],
            ["nothing returned", () => undefined, all],
        ];
        for (const [name, callback, woken] of outcomes) {
            const mark = world.changeStamps.advance();
            positions.stream({write: {p: Position}}).forEach(({p}) => callback(p));
            expect([name, rowsChangedSince(world, mark, [Position])]).toEqual([name, woken]);
        }
    });

    test("only the written block wakes, in a column of any length", () => {
        const all = spawn(MANY_BLOCKS * BLOCK_SIZE);
        for (const block of [0, MANY_BLOCKS - 1]) {
            const mark = world.changeStamps.advance(), firstRow = block * BLOCK_SIZE;
            positions.stream({write: {p: Position}}).forEach(({p}) => p.x === firstRow ? undefined : Unchanged);
            expect(rowsChangedSince(world, mark, [Position])).toEqual(all.slice(firstRow, firstRow + BLOCK_SIZE));
        }
    });

    test("a removal wakes the whole archetype, but no additions filter", () => {
        const all = spawn(SEVERAL_BLOCKS);
        const mark = world.changeStamps.advance();
        em.destroyEntity(all[0]);
        expect(rowsChangedSince(world, mark, [Position]).length).toBe(SEVERAL_BLOCKS - 1);
        expect(rowsChangedSince(world, mark, [Position], [], ADDITIONS)).toEqual([]);
    });

    test("a new row still wakes an additions filter when a removal moves it into another block", () => {
        for (const state of [ENABLED, DISABLED]) {
            const all = spawn(BLOCK_SIZE);
            const mark = world.changeStamps.advance();
            const [created] = spawn(1);
            em.setEnabledState(created, state);
            world.changeStamps.advance();
            em.destroyEntity(all[0]);
            expect(rowsChangedSince(world, mark, [Position], [], {...ADDITIONS, includeDisabled: true}).includes(created)).toBe(true);
            for (const entity of [...all.slice(1), created]) em.destroyEntity(entity);
        }
    });

    test("an arrival wakes only its own block for an additions filter, and not the archetype it left", () => {
        const movers = spawn(SEVERAL_BLOCKS);
        for (let i = 0; i < SEVERAL_BLOCKS; i++) em.createEntity(undefined, [new Position(), new Velocity(), new Tag()]);
        const mover = movers[SEVERAL_BLOCKS / 2];
        const buffered = (record: (buffer: EntityCommandBuffer) => void) => () => {
            const buffer = new EntityCommandBuffer();
            record(buffer);
            buffer.playback(em);
        };
        const arrivals: readonly (readonly [string, () => void, boolean])[] = [
            ["add", () => em.addComponent(mover, new Tag()), true],
            ["remove", () => em.removeComponent(mover, Tag), false],
            ["buffered add", buffered(buffer => buffer.addComponent(mover, new Tag())), true],
            ["buffered remove", buffered(buffer => buffer.removeComponent(mover, Tag)), false],
        ];
        for (const [name, move, tagged] of arrivals) {
            const mark = world.changeStamps.advance();
            move();
            const inTagged = rowsChangedSince(world, mark, [Position, Tag], [], ADDITIONS);
            const inUntagged = rowsChangedSince(world, mark, [Position], [Tag], ADDITIONS);
            const [target, source] = tagged ? [inTagged, inUntagged] : [inUntagged, inTagged];
            expect([name, target.includes(mover), target.length < BLOCK_SIZE, source]).toEqual([name, true, true, []]);
        }
        const mark = world.changeStamps.advance();
        const created = em.createEntity("created", [new Position()]);
        expect(rowsChangedSince(world, mark, [Position], [], ADDITIONS)).toEqual([created]);
    });
});
