import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "./world";
import {Component} from "./component";
import type {EntityArchetype} from "./entityArchetype";
import {EntityQuery} from "./entityQuery";
import {getOwner} from "./ownership";
import {DISABLED, Position, Velocity} from "./coreTestFixtures";

const TYPES = Array.from({length: 20}, () => class extends Component {
});
const [Heavy, Light] = TYPES;
const SUBSET_TYPES = TYPES.slice(0, 9);

let world: World;

beforeEach(() => {
    world = new World({platform: new MemoryPlatform()});
});

describe("archetype lookup", () => {
    test("every set of types has one archetype, whatever the order, repeats, length or class and token spelling of the list", () => {
        const archetypes = world.archetypes;
        const bySubset: EntityArchetype[] = [];
        const subset = (mask: number) => SUBSET_TYPES.filter((_, i) => mask & (1 << i));
        for (let mask = 0; mask < 1 << SUBSET_TYPES.length; mask++) bySubset.push(archetypes.getOrCreate(subset(mask)));
        expect(new Set(bySubset).size).toBe(bySubset.length);
        for (let mask = 0; mask < bySubset.length; mask++) {
            expect(archetypes.getOrCreate(subset(mask).reverse())).toBe(bySubset[mask]);
            expect(bySubset[mask].componentTypes.length).toBe(subset(mask).length);
        }

        const longest = archetypes.getOrCreate(TYPES);
        expect(archetypes.getOrCreate([...TYPES.map(type => type.type()), ...TYPES].reverse())).toBe(longest);
        expect(longest.componentTypes.length).toBe(TYPES.length);
    });
});

function reaches(from: object, target: object): boolean {
    const seen = new Set<unknown>(), open: unknown[] = [from];
    while (open.length > 0) {
        const value = open.pop();
        if (value === target) return true;
        if (value === null || typeof value !== "object" || ArrayBuffer.isView(value) || seen.has(value)) continue;
        seen.add(value);
        if (value instanceof Map) open.push(...value.keys(), ...value.values());
        else if (value instanceof Set) open.push(...value);
        else open.push(...Object.values(value));
    }
    return false;
}

describe("archetype pruning", () => {
    test("nothing holds on to a pruned archetype, wherever it stood in a query that has streamed it", () => {
        const em = world.entityManager, positions = new EntityQuery(world, [Position]);
        const countStreamed = () => positions.stream({read: {position: Position}}).count();
        const [first, middle, last] = [new Velocity(1), new Heavy(), new Light()].map(extra => em.createEntity("e", [new Position(1), extra]));
        const archetypeOf = new Map([last, first, middle].map(entity => [entity, getOwner(world, entity)!]));
        let left = archetypeOf.size;
        expect(countStreamed()).toBe(left);
        for (const [entity, archetype] of archetypeOf) {
            expect(reaches(positions, archetype)).toBe(true);
            em.destroyEntity(entity);
            expect(world.archetypes.prune()).toBe(1);
            expect(reaches(positions, archetype)).toBe(false);
            expect(countStreamed()).toBe(--left);
        }
    });

    test("an entity that goes back to a pruned set of types is still found by queries, whichever way it changes", () => {
        const em = world.entityManager;
        const moving = new EntityQuery(world, [Velocity]), still = new EntityQuery(world, [Position], [Velocity]);
        const e = em.createEntity("e", [new Position(1)]);
        for (let round = 0; round < 2; round++) {
            em.addComponent(e, new Velocity(round));
            expect(world.archetypes.prune()).toBe(1);
            expect([[...moving], [...still]]).toEqual([[e], []]);
            em.removeComponent(e, Velocity);
            expect(world.archetypes.prune()).toBe(1);
            expect([[...moving], [...still]]).toEqual([[], [e]]);
        }
        expect([[...moving.archetypes].length, [...still.archetypes].length]).toEqual([0, 1]);
        expect(em.getComponent<Position>(e, Position)!.x).toBe(1);
    });

    test("only archetypes without entities go, disabled ones count, and the archetype new entities start in stays", () => {
        const em = world.entityManager;
        const start = world.archetypes.getOrCreate([]);
        const holders = SUBSET_TYPES.map((_, i) => em.createEntity(undefined, SUBSET_TYPES.slice(0, i + 1).map(type => new type())));
        em.setEnabledState(holders[0], DISABLED);
        const unused = world.archetypes.getOrCreate([TYPES[7], TYPES[8]]);

        world.archetypes.prune();

        holders.forEach((entity, i) => expect(world.archetypes.getOrCreate(SUBSET_TYPES.slice(0, i + 1))).toBe(getOwner(world, entity)!));
        expect(em.isEnabled(holders[0])).toBe(false);
        expect(world.archetypes.getOrCreate([])).toBe(start);
        expect(world.archetypes.getOrCreate([TYPES[8], TYPES[7]])).not.toBe(unused);
    });
});
