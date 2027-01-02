import type {LandBiome} from "../../../demo/underworks/scripts/land/landComponents";
import {landNoise} from "../../../demo/underworks/scripts/land/landNoise";
import type {LandBuilder, ResourceSpot} from "./landBuilder";
import {isWithin} from "./landGrid";

const STAND_TRIES = 8000;
const STANDS_APART_TILES = 25;
const MOST_STANDS = 110;
const EDGE_ROOM_TILES = 20;
const STAND_TILES = 6;
const SOLID_APART_TILES = 4;
const CLEAR_SHARE = 0.85;
const CRAMPED_CLEAR_SHARE = 0.62;
const PLANT_SEED = 81;
const PLANTS_FROM = 0.56;
const BEST_TIER = 4;
const RARE_FROM_TIER = 3;

type DistrictPlan = readonly [name: string, danger: number, left: number, top: number, columns: number, rows: number];

const DISTRICTS: readonly DistrictPlan[] = [
    ["West meadow", 0, 138, 108, 62, 100], ["East meadow", 0, 202, 108, 64, 104], ["South fields", 0, 138, 244, 128, 46],
    ["Forest edge", 1, 100, 110, 36, 184], ["Pipe woods", 2, 36, 108, 64, 188], ["North woods", 2, 14, 60, 88, 48], ["Old roots", 2, 40, 296, 92, 90],
    ["Near yards", 1, 268, 180, 62, 112], ["Tall stacks", 2, 330, 100, 56, 192], ["Outer yards", 2, 304, 50, 82, 50], ["Long yards", 2, 268, 104, 62, 76],
    ["Cloud edge", 1, 100, 56, 206, 48], ["High ridge", 2, 100, 14, 206, 42],
    ["Upper tunnels", 1, 132, 296, 210, 44], ["Lower tunnels", 2, 132, 340, 254, 46],
];

interface Stand {
    readonly kind: "wood" | "ore" | "fibre" | "stone" | "scrap";
    readonly tileAt: (tier: number) => string;
    readonly isOpen?: boolean;
}

const WOOD: Stand = {kind: "wood", tileAt: tier => tier >= RARE_FROM_TIER ? "ancientTree" : "forestTree"};
const ORE: Stand = {kind: "ore", tileAt: tier => tier >= RARE_FROM_TIER ? "underCrystal" : "underOre"};
const SCRAP: Stand = {kind: "scrap", tileAt: () => "scrapHeap"};

const STANDS: Readonly<Record<LandBiome, readonly Stand[]>> = {
    Meadow: [{kind: "fibre", tileAt: () => "meadowFlax", isOpen: true}, {kind: "stone", tileAt: () => "stoneBlocks"}, {kind: "wood", tileAt: () => "meadowTree"}],
    Forest: [WOOD, {kind: "fibre", tileAt: () => "forestFlax", isOpen: true}, WOOD],
    Halls: [SCRAP],
    Heights: [{kind: "stone", tileAt: () => "paleBlocks"}, {kind: "ore", tileAt: () => "heathOre"}, {kind: "fibre", tileAt: () => "heathFlax", isOpen: true}],
    Underground: [ORE],
};

export function nameDistricts(land: LandBuilder): void {
    const {scale} = land.biomes;
    for (const [name, danger, left, top, columns, rows] of DISTRICTS) land.area({name, danger, kind: "Resource", work: [], left: Math.round(left * scale), top: Math.round(top * scale), columns: Math.round(columns * scale), rows: Math.round(rows * scale)});
}

export function standResources(land: LandBuilder): void {
    const {random, biomes, areas, tilesAcross} = land, stands: ResourceSpot[] = [], countOf = new Map<LandBiome, number>(), within = tilesAcross - 2 * EDGE_ROOM_TILES, most = MOST_STANDS * biomes.scale ** 2;
    const mostDangerous = [...areas].sort((a, b) => b.danger - a.danger);
    for (let attempt = 0; attempt < STAND_TRIES * biomes.scale ** 2 && stands.length < most; attempt++) {
        const x = EDGE_ROOM_TILES + random.indexBelow(within), y = EDGE_ROOM_TILES + random.indexBelow(within), biome = biomes.at(x, y), area = mostDangerous.find(({danger, work, ...rectangle}) => (danger > 2 || work.length === 0) && isWithin(rectangle, x, y));
        if (area === undefined || stands.some(stand => Math.hypot(x - stand.x, y - stand.y) < STANDS_APART_TILES) || openShareAround(land, x, y) < (biome === "Underground" ? CRAMPED_CLEAR_SHARE : CLEAR_SHARE)) continue;
        const turn = countOf.get(biome) ?? 0, {kind, tileAt, isOpen = false} = STANDS[biome][turn % STANDS[biome].length], tier = area.danger > 2 ? BEST_TIER : Math.min(BEST_TIER - 1, biomes.tierAt(x, y)), spot = {kind, tier, x, y, radius: STAND_TILES};
        countOf.set(biome, turn + 1);
        stands.push(spot);
        area.resources.push(spot);
        fillStand(land, spot, tileAt(tier), isOpen);
    }
}

function openShareAround(land: LandBuilder, x: number, y: number): number {
    let free = 0, all = 0;
    land.grid.eachInEllipse({x, y}, STAND_TILES, STAND_TILES, (tileX, tileY) => {
        all++;
        free += land.isRoad(tileX, tileY) || land.isKept(tileX, tileY) ? Number.NEGATIVE_INFINITY : Number(land.grid.isOpen(tileX, tileY));
    });
    return free / all;
}

function fillStand({grid, random}: LandBuilder, {x, y, kind, tier}: ResourceSpot, tile: string, isOpen: boolean): void {
    if (isOpen) {
        grid.eachInEllipse({x, y}, STAND_TILES, STAND_TILES, (tileX, tileY) => {
            if (grid.isOpen(tileX, tileY) && landNoise(tileX / 2, tileY / 2, PLANT_SEED) > PLANTS_FROM) grid.put(tileX, tileY, tile);
        });
        return;
    }
    if (kind === "scrap") {
        grid.ellipse({x, y}, 2 + tier * 0.7, 1.6 + tier * 0.5, tile);
        return;
    }
    for (let down = -1; down <= 1; down++) for (let right = -1; right <= 1; right++) {
        const spotX = x + right * SOLID_APART_TILES + random.indexBelow(2) * (down % 2), spotY = y + down * SOLID_APART_TILES;
        if (grid.isOpen(spotX, spotY) && grid.hasRoomAround(spotX, spotY, 1)) grid.put(spotX, spotY, tile);
    }
}
