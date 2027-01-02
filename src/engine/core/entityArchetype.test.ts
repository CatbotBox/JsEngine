import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "./world";
import {Component} from "./component";
import type {EntityArchetype} from "./entityArchetype";

const TYPES = Array.from({length: 20}, () => class extends Component {
});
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
