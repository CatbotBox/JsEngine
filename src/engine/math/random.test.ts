import {App} from "../core";
import type {World} from "../core";
import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {Mulberry32Random} from "./randomSource";
import {Random, seededRandomOf} from "./random";

const DEMO_SEED = 20261116;
const OTHER_SEED = 7;
const DRAWS = 100;
const SCRIPTED_VALUES = [0, 0.25, 0.5, 0.999];
const THIRD_SEED = 3;
const RANGE_MIN = -2;
const RANGE_MAX = 6;
const LENGTH = 4;

function draw(source: {next(): number}, count: number): number[] {
    return Array.from({length: count}, () => source.next());
}

function emptyWorld(): World {
    return new App({platform: new MemoryPlatform()}).createWorld();
}

function withScriptedMathRandom<T>(values: readonly number[], run: () => T): T {
    const realRandom = Math.random;
    const scripted = [...values];
    Math.random = () => scripted.shift()!;
    try {
        return run();
    } finally {
        Math.random = realRandom;
    }
}

describe("Random", () => {
    test("a seed draws the mulberry32 sequence for that seed", () => {
        expect(draw(new Random(DEMO_SEED), DRAWS)).toEqual(draw(new Mulberry32Random(DEMO_SEED), DRAWS));
    });

    test("without a seed it reads Math.random at each draw; between scales a draw into [min, max) and indexBelow floors it into [0, length)", () => {
        const betweens = withScriptedMathRandom(SCRIPTED_VALUES, () => {
            const random = new Random();
            return SCRIPTED_VALUES.map(() => random.between(RANGE_MIN, RANGE_MAX));
        });
        expect(betweens).toEqual(SCRIPTED_VALUES.map(value => RANGE_MIN + (RANGE_MAX - RANGE_MIN) * value));
        const indices = withScriptedMathRandom(SCRIPTED_VALUES, () => {
            const random = new Random();
            return SCRIPTED_VALUES.map(() => random.indexBelow(LENGTH));
        });
        expect(indices).toEqual([0, 1, 2, 3]);
    });

    test("reseedIfChanged and setting the seed restart the sequence only when the seed changes", () => {
        const reseeds: readonly ((random: Random, seed: number) => void)[] = [(random, seed) => random.reseedIfChanged(seed), (random, seed) => random.seed = seed];
        for (const reseed of reseeds) {
            const random = new Random(DEMO_SEED), reference = new Mulberry32Random(DEMO_SEED);
            expect(random.next()).toBe(reference.next());
            reseed(random, DEMO_SEED);
            expect(random.next()).toBe(reference.next());
            reseed(random, OTHER_SEED);
            expect(draw(random, DRAWS)).toEqual(draw(new Mulberry32Random(OTHER_SEED), DRAWS));
        }
    });
});

describe("seededRandomOf", () => {
    test("callers with different seeds take turns in one world and each gets the sequence of its own seed", () => {
        const world = emptyWorld(), seeds = [DEMO_SEED, OTHER_SEED, undefined, THIRD_SEED];
        const drawn = seeds.map((): number[] => []);
        for (let turn = 0; turn < DRAWS; turn++) seeds.forEach((seed, index) => drawn[index].push(seededRandomOf(world, seed).next()));
        seeds.forEach((seed, index) => {
            if (seed !== undefined) expect(drawn[index]).toEqual(draw(new Mulberry32Random(seed), DRAWS));
        });
    });

    test("callers with the same seed share one sequence, also with a Random of that seed in the world", () => {
        const world = emptyWorld(), own = world.resources.insert(new Random(DEMO_SEED));
        expect([seededRandomOf(world, DEMO_SEED), seededRandomOf(world, DEMO_SEED)]).toEqual([own, own]);
        expect(seededRandomOf(world, OTHER_SEED)).toBe(seededRandomOf(world, OTHER_SEED));
    });

    test("the world's Random keeps its seed when others ask for another one", () => {
        const world = emptyWorld(), own = world.resources.insert(new Random(DEMO_SEED)), reference = new Mulberry32Random(DEMO_SEED);
        expect(own.next()).toBe(reference.next());
        seededRandomOf(world, OTHER_SEED).next();
        expect([world.resources.get(Random).seed, own.next()]).toEqual([DEMO_SEED, reference.next()]);
    });

    test("the first seed asked for is the seed of a world that has no Random yet", () => {
        const world = emptyWorld();
        expect(seededRandomOf(world, DEMO_SEED)).toBe(world.resources.get(Random));
    });
});
