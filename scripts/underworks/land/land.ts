import type {LandBiome} from "../../../demo/underworks/scripts/land/landComponents";
import {landNoise} from "../../../demo/underworks/scripts/land/landNoise";
import type {FixtureName} from "../art/fixtures";
import {DRAWN_TILES_ACROSS} from "./biomes";
import {buildHalls} from "./landHalls";
import {cutChasms, raiseHeights} from "./landHeights";
import {LandBuilder} from "./landBuilder";
import type {NamedArea, PlacedFixture} from "./landBuilder";
import type {LandGrid} from "./landGrid";
import {nameDistricts, standResources} from "./landResources";
import {buildForest, buildMeadow, sinkWheels} from "./landSights";
import {layRoads, raiseBorderGates} from "./landRoads";
import {buildTown, GATE_HALL, TOWN_MIDDLE} from "./landTown";
import {digUnderground, softenRock} from "./landUnderground";
import {markWilds} from "./landWilds";

export {CRANKS, GATE, SPAWN_AREA, TOWN_MIDDLE} from "./landTown";

const EDGE_TILES = 13;
const EDGE_SWAY_TILES = 5;
const EDGE_PATCH_TILES = 7;
const TREE_TRIES_PER_TILE = 0.75;
const TREE_ROOM_TILES = 3;
const PROP_TRIES_PER_TILE = 0.0075;
const FOREST_PROP_CHANCE = 0.04;
const STONE_CHANCE = 0.09;
const WILDNESS_PER_TIER = 0.022;
const SEEDS = {thicket: 23, fine: 24, scrap: 25, grass: 26, rock: 27, trees: 28} as const;
const HALF = 0.5;

const OPEN_TILE: Readonly<Record<LandBiome, string>> = {Meadow: "meadow", Forest: "forestFloor", Halls: "cinder", Heights: "heath", Underground: "darkRock"};
const EDGE_TILE: Readonly<Record<LandBiome, string>> = {Meadow: "thicket", Forest: "thicket", Halls: "scrapHeap", Heights: "mist", Underground: "darkRock"};
const TREES_PER_TRY: Readonly<Record<LandBiome, number>> = {Meadow: 0.16, Forest: 1, Halls: 0.35, Heights: 0.2, Underground: 0};
const TREES_FROM: Readonly<Record<LandBiome, number>> = {Meadow: 0.52, Forest: 0, Halls: 0.35, Heights: 0.35, Underground: 1};
const TREE_ON: Readonly<Record<string, {readonly tree: string, readonly stone: string}>> = {
    meadow: {tree: "meadowTree", stone: "meadowBoulder"},
    forestFloor: {tree: "forestTree", stone: "forestBoulder"},
    heath: {tree: "heathTree", stone: "heathBoulder"},
};
const PROPS: Partial<Readonly<Record<LandBiome, readonly FixtureName[]>>> = {
    Halls: ["crates", "spool", "barrels", "tankRed", "crates", "boiler", "brokenEngine", "tankTeal", "spool", "barrels"],
    Forest: ["barrels", "tankTeal", "brokenEngine", "spool"],
    Underground: ["crates", "spool", "barrels", "boiler", "tankTeal", "tankRed"],
};

export interface Land {
    readonly grid: LandGrid;
    readonly fixtures: readonly PlacedFixture[];
    readonly areas: readonly NamedArea[];
    readonly townShift: {readonly x: number, readonly y: number};
}

function layBiomes({grid, biomes, tilesAcross}: LandBuilder): void {
    for (let y = 0; y < tilesAcross; y++) for (let x = 0; x < tilesAcross; x++) {
        const biome = biomes.at(x, y), edge = EDGE_TILES + (landNoise(x / EDGE_PATCH_TILES, y / EDGE_PATCH_TILES, SEEDS.fine) - HALF) * EDGE_SWAY_TILES;
        const isEdge = x < edge || y < edge || x >= tilesAcross - edge || y >= tilesAcross - edge, isGrassyYard = biome === "Halls" && landNoise(x / 12, y / 12, SEEDS.grass) > 0.69;
        grid.put(x, y, isEdge ? EDGE_TILE[biome] : isGrassyYard ? "meadow" : OPEN_TILE[biome]);
    }
}

function growThickets(land: LandBuilder): void {
    const {grid, biomes, tilesAcross} = land, mixed = (x: number, y: number, seed: number, patchTiles: number, fineTiles: number, fineShare: number): number => landNoise(x / patchTiles, y / patchTiles, seed) * (1 - fineShare) + landNoise(x / fineTiles, y / fineTiles, SEEDS.fine) * fineShare;
    for (let y = 0; y < tilesAcross; y++) for (let x = 0; x < tilesAcross; x++) {
        const tile = grid.tileAt(x, y), biome = biomes.at(x, y);
        if (!["meadow", "forestFloor", "cinder", "heath"].includes(tile) || land.isKept(x, y) || land.isRoad(x, y)) continue;
        const thick = mixed(x, y, SEEDS.thicket, 13, 5, 0.25) + (biomes.tierAt(x, y) - 1) * WILDNESS_PER_TIER;
        if (biome === "Forest" && tile === "forestFloor" && thick > 0.63 || biome === "Meadow" && tile === "meadow" && thick > 0.74) grid.put(x, y, "thicket");
        if (biome === "Halls" && mixed(x, y, SEEDS.scrap, 9, 4, 0.3) > 0.7) grid.put(x, y, tile === "cinder" ? "scrapHeap" : "thicket");
        if (biome === "Heights" && tile === "heath" && mixed(x, y, SEEDS.rock, 10, 4, 0.25) > 0.68) grid.put(x, y, "paleRock");
    }
}

function strewProps(land: LandBuilder): void {
    const {random, biomes, tilesAcross} = land;
    for (let attempt = 0; attempt < tilesAcross * tilesAcross * PROP_TRIES_PER_TILE; attempt++) {
        const x = random.indexBelow(tilesAcross), y = random.indexBelow(tilesAcross), biome = biomes.at(x, y), names = PROPS[biome];
        if (names === undefined || land.isKept(x, y) || biome === "Forest" && random.next() > FOREST_PROP_CHANCE) continue;
        land.tryPlace(names[random.indexBelow(names.length)], x, y, TREE_ROOM_TILES);
    }
}

function growTrees(land: LandBuilder): void {
    const {grid, random, biomes, tilesAcross} = land;
    for (let attempt = 0; attempt < tilesAcross * tilesAcross * TREE_TRIES_PER_TILE; attempt++) {
        const x = random.indexBelow(tilesAcross), y = random.indexBelow(tilesAcross), biome = biomes.at(x, y), isTree = random.next() < TREES_PER_TRY[biome], kinds = TREE_ON[grid.tileAt(x, y)];
        if (!isTree || kinds === undefined || land.isKept(x, y) || landNoise(x / 19, y / 19, SEEDS.trees) < TREES_FROM[biome]) continue;
        if (!grid.hasRoomAround(x, y, TREE_ROOM_TILES) || [-2, 0, 2].some(down => [-2, 0, 2].some(right => land.isRoad(x + right, y + down)))) continue;
        grid.put(x, y, random.next() < STONE_CHANCE ? kinds.stone : kinds.tree);
    }
}

export function landFromSeed(seed: number, tilesAcross = DRAWN_TILES_ACROSS): Land {
    const land = new LandBuilder(seed, tilesAcross), {grid} = land;
    layBiomes(land);
    digUnderground(land);
    sinkWheels(land);
    layRoads(land);
    buildTown(land);
    buildMeadow(land);
    buildForest(land);
    buildHalls(land);
    cutChasms(land);
    raiseHeights(land);
    raiseBorderGates(land);
    markWilds(land);
    nameDistricts(land);
    growThickets(land);
    grid.smoothHeaps();
    standResources(land);
    strewProps(land);
    growTrees(land);
    softenRock(land);
    grid.widenGaps();
    let townShift = grid.shift, reached = new Set<number>();
    land.around(TOWN_MIDDLE.x, TOWN_MIDDLE.y, () => {
        townShift = grid.shift;
        reached = grid.reachableFrom([TOWN_MIDDLE]);
        grid.each(GATE_HALL, (x, y) => reached.add((y + townShift.y) * tilesAcross + x + townShift.x));
    });
    grid.closeUnreachable(reached);
    return {grid, fixtures: land.fixtures, areas: land.areas, townShift};
}
