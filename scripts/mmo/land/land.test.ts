import {describe, expect, test} from "../../../src/engine/testing/harness";
import {LAND_TILES} from "../art/landLook";
import {BiomeMap, DRAWN_TILES_ACROSS} from "./biomes";
import {landFromSeed} from "./land";
import type {Land} from "./land";
import {isWithin} from "./landGrid";

const SEED = 1;
const OTHER_SEED = 2;
const LARGER_TILES_ACROSS = 480;
const LEAST_BIOME_SHARE = 0.1;
const MOST_BIOME_SHARE = 0.3;
const MOST_DANGER = 3;
const BEST_TIER = 4;
const LEAST_OPEN_SHARE = 0.4;
const FAR_FROM_TOWN_TILES = 150;
const LEAST_LAWLESS = 3;
const TOWN = {x: 200, y: 222};
const SOLID_LETTERS = new Set(LAND_TILES.filter(({solid}) => solid === true).map(({letter}) => letter));

const land = landFromSeed(SEED);

function openShareOf({grid}: Land, {left, top, columns, rows}: Land["areas"][number]): number {
    const texts = grid.rowTexts();
    let open = 0;
    for (let y = top; y < top + rows; y++) for (let x = left; x < left + columns; x++) open += Number(!SOLID_LETTERS.has(texts[y][x]));
    return open / (columns * rows);
}

const TWO_LANDS_LIMIT_MS = 60_000;

describe("the land of the MMO Game", () => {
    test("is the same for the same seed and another one for another seed", () => {
        expect(landFromSeed(SEED).grid.rowTexts()).toEqual(land.grid.rowTexts());
        expect(landFromSeed(OTHER_SEED).grid.rowTexts()).not.toEqual(land.grid.rowTexts());
    }, TWO_LANDS_LIMIT_MS);

    test("is made of five biomes, none of them tiny or the whole land", () => {
        const biomes = new BiomeMap(DRAWN_TILES_ACROSS), tilesOf = new Map<string, number>();
        for (let y = 0; y < DRAWN_TILES_ACROSS; y++) for (let x = 0; x < DRAWN_TILES_ACROSS; x++) tilesOf.set(biomes.at(x, y), (tilesOf.get(biomes.at(x, y)) ?? 0) + 1);
        const shares = [...tilesOf.values()].map(tiles => tiles / DRAWN_TILES_ACROSS ** 2);
        expect(shares.length).toBe(5);
        expect(shares.filter(share => share < LEAST_BIOME_SHARE || share > MOST_BIOME_SHARE)).toEqual([]);
    });

    test("has a camp in every biome but the one with the town", () => {
        expect(land.areas.filter(({kind}) => kind === "Camp").map(({biome}) => biome).sort()).toEqual(["Forest", "Halls", "Heights", "Underground"]);
        expect(land.areas.filter(({kind}) => kind === "Trade").map(({biome}) => biome)).toEqual(["Meadow", "Meadow"]);
    });

    test("is lawless only far from the town, where the best resources are", () => {
        const lawless = land.areas.filter(({danger}) => danger === MOST_DANGER);
        expect(lawless.length >= LEAST_LAWLESS).toBe(true);
        expect(lawless.filter(({left, top, columns, rows}) => Math.hypot(left + columns / 2 - TOWN.x, top + rows / 2 - TOWN.y) < FAR_FROM_TOWN_TILES).map(({name}) => name)).toEqual([]);
        expect(land.areas.flatMap(({danger, resources}) => resources.map(({tier}) => (tier === BEST_TIER) === (danger === MOST_DANGER))).every(Boolean)).toBe(true);
        expect(lawless.every(({resources}) => resources.length > 0)).toBe(true);
    });

    test("is safe in the town, on the meadow and at the edge of the forest", () => {
        expect(land.areas.filter(({biome, danger}) => biome === "Meadow" && danger > 1).map(({name}) => name)).toEqual([]);
        expect(land.areas.find(({name}) => name === "Forest edge")?.danger).toBe(1);
    });

    test("has wood, ore, fibre, stone and scrap to gather", () => {
        expect([...new Set(land.areas.flatMap(({resources}) => resources.map(({kind}) => kind)))].sort()).toEqual(["fibre", "ore", "scrap", "stone", "wood"]);
    });

    test("keeps the ground free that players will build on", () => {
        const lots = land.areas.filter(({kind}) => kind === "Free");
        expect(lots.length > 0).toBe(true);
        expect(land.fixtures.filter(({left, top}) => lots.some(lot => isWithin(lot, left, top))).map(({name}) => name)).toEqual([]);
        expect(lots.filter(lot => openShareOf(land, lot) < 1).map(({name}) => name)).toEqual([]);
    });

    test("leaves room to walk in every area under the sky", () => {
        expect(land.areas.filter(({danger, biome}) => danger < MOST_DANGER && biome !== "Underground").filter(area => openShareOf(land, area) < LEAST_OPEN_SHARE).map(({name}) => name)).toEqual([]);
    });

    test("grows with its size and keeps its places", () => {
        const larger = landFromSeed(SEED, LARGER_TILES_ACROSS);
        expect(larger.grid.rowTexts().length).toBe(LARGER_TILES_ACROSS);
        const placesOf = ({areas}: Land): string[] => areas.map(({name, biome}) => `${name}: ${biome}`);
        expect(placesOf(larger)).toEqual(placesOf(land));
    });
});
