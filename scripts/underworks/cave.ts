import {Random} from "../../src/engine/math";
import {CAVE_TILES, CaveGrid, CaveLetter, isWithin} from "./caveGrid";
import type {TileRectangle, TileSpot} from "./caveGrid";
import {CaveNoise} from "./caveNoise";
import {cheapestPath} from "./cavePaths";

const EDGE_TILES = 8;
const CLOSED_COST = 60;
const SLOWEST_ROCK_COST = 16;
const ROCK_PATCH_TILES = 8;
const WIDTH_PATCH_TILES = 23;
const FLOOR_PATCH_TILES = 5;
const NARROWEST_TUNNEL_TILES = 1.7;
const WIDEST_TUNNEL_TILES = 2.9;
const HALL_TRIES = 4000;
const HALLS_APART_TILES = 62;
const SMALLEST_HALL_TILES = 9;
const LARGEST_HALL_TILES = 15;
const HALL_FLATTENING = 0.75;
const EXTRA_TUNNEL_CHANCE = 0.45;
const NEAREST_HALLS = 4;
const POCKETS = 70;
const SMALLEST_POCKET_TILES = 2.5;
const LARGEST_POCKET_TILES = 5;
const ROUGH_FLOOR_FROM = 0.62;
const PEBBLE_CHANCE = 0.06;
const RIVET_SPACING_TILES = 3;
const LANDMARK_TILES = 4;
const HALF = 0.5;
const SOFT_PATCH_TILES = 6;
const SOFT_FROM = 0.58;
const SOFT_REACH_TILES = 4;

const START_HALL: TileRectangle = {left: 183, top: 206, columns: 34, rows: 19};
const MACHINE_HALL: TileRectangle = {left: 185, top: 182, columns: 30, rows: 20};
const MACHINE_WALL: TileRectangle = {left: 183, top: 202, columns: 34, rows: 4};
const CLOSED_AROUND_MACHINE: TileRectangle = {left: 177, top: 174, columns: 46, rows: 32};
const CORNER_CUTS_TILES = [5, 3, 2, 1, 1];
export const GATE: TileRectangle = {left: 197, top: 202, columns: 6, rows: 4};
export const CRANKS: readonly TileSpot[] = [{x: 187, y: 211}, {x: 212, y: 211}, {x: 200, y: 219}];
export const SPAWN_AREA: TileRectangle = {left: 190, top: 208, columns: 20, rows: 10};
const START: TileSpot = {x: 200, y: 214};
const BEHIND_GATE: TileSpot = {x: 200, y: 192};

interface Hall extends TileSpot {
    readonly radiusX: number;
    readonly radiusY: number;
}

export interface Cave {
    readonly grid: CaveGrid;
    readonly landmarks: readonly TileRectangle[];
}

function distanceBetween(a: TileSpot, b: TileSpot): number {
    return Math.hypot(a.x - b.x, a.y - b.y);
}

function scatteredHalls(random: Random): Hall[] {
    const halls: Hall[] = [{...START, radiusX: LARGEST_HALL_TILES, radiusY: LARGEST_HALL_TILES}], margin = EDGE_TILES + LARGEST_HALL_TILES;
    for (let attempt = 0; attempt < HALL_TRIES; attempt++) {
        const radiusX = random.between(SMALLEST_HALL_TILES, LARGEST_HALL_TILES);
        const hall = {x: Math.round(random.between(margin, CAVE_TILES - margin)), y: Math.round(random.between(margin, CAVE_TILES - margin)), radiusX, radiusY: Math.max(SMALLEST_HALL_TILES, radiusX * random.between(HALL_FLATTENING, 1))};
        if (halls.every(other => distanceBetween(hall, other) >= HALLS_APART_TILES)) halls.push(hall);
    }
    return halls;
}

function tunnelsBetween(halls: readonly Hall[], random: Random): (readonly [Hall, Hall])[] {
    const joined = [halls[0]], tunnels: (readonly [Hall, Hall])[] = [], isDug = (a: Hall, b: Hall): boolean => tunnels.some(([from, to]) => from === a && to === b || from === b && to === a);
    while (joined.length < halls.length) {
        const waiting = halls.filter(hall => !joined.includes(hall));
        const [from, to] = joined.flatMap(from => waiting.map(to => [from, to] as const)).reduce((best, pair) => distanceBetween(...pair) < distanceBetween(...best) ? pair : best);
        tunnels.push([from, to]);
        joined.push(to);
    }
    for (const hall of halls) {
        const nearest = halls.filter(other => other !== hall).sort((a, b) => distanceBetween(hall, a) - distanceBetween(hall, b)).slice(0, NEAREST_HALLS);
        for (const other of nearest) if (!isDug(hall, other) && random.next() < EXTRA_TUNNEL_CHANCE) tunnels.push([hall, other]);
    }
    return tunnels;
}

function carveRoom(grid: CaveGrid, room: TileRectangle): void {
    grid.fill(room, CaveLetter.Plate);
    CORNER_CUTS_TILES.forEach((cut, row) => {
        for (const y of [room.top + row, room.top + room.rows - 1 - row]) for (let x = 0; x < cut; x++) {
            grid.put(room.left + x, y, CaveLetter.Rock);
            grid.put(room.left + room.columns - 1 - x, y, CaveLetter.Rock);
        }
    });
}

function isNearOpen(grid: CaveGrid, x: number, y: number): boolean {
    for (let down = -SOFT_REACH_TILES; down <= SOFT_REACH_TILES; down++) for (let right = -SOFT_REACH_TILES; right <= SOFT_REACH_TILES; right++) if (grid.isOpen(x + right, y + down)) return true;
    return false;
}

function softenRock(grid: CaveGrid, random: Random, isKeptHard: (x: number, y: number) => boolean): void {
    const patches = new CaveNoise(random, CAVE_TILES, SOFT_PATCH_TILES), soft: TileSpot[] = [];
    for (let y = 0; y < CAVE_TILES; y++) for (let x = 0; x < CAVE_TILES; x++) {
        if (grid.letterAt(x, y) === CaveLetter.Rock && !isKeptHard(x, y) && patches.at(x, y) > SOFT_FROM && isNearOpen(grid, x, y)) soft.push({x, y});
    }
    for (const {x, y} of soft) grid.put(x, y, CaveLetter.SoftRock);
}

function dressFloors(grid: CaveGrid, random: Random): void {
    const patches = new CaveNoise(random, CAVE_TILES, FLOOR_PATCH_TILES);
    for (let y = 0; y < CAVE_TILES; y++) for (let x = 0; x < CAVE_TILES; x++) {
        const letter = grid.letterAt(x, y), isPebble = random.next() < PEBBLE_CHANCE;
        if (letter === CaveLetter.Floor) grid.put(x, y, isPebble ? CaveLetter.PebbleFloor : patches.at(x, y) > ROUGH_FLOOR_FROM ? CaveLetter.RoughFloor : CaveLetter.Floor);
        if (letter === CaveLetter.Plate && x % RIVET_SPACING_TILES === 0 && y % RIVET_SPACING_TILES === 0) grid.put(x, y, CaveLetter.RivetedPlate);
    }
}

export function caveFromSeed(seed: number): Cave {
    const random = new Random(seed), grid = new CaveGrid(), halls = scatteredHalls(random), otherHalls = halls.slice(1);
    const rock = new CaveNoise(random, CAVE_TILES, ROCK_PATCH_TILES), widths = new CaveNoise(random, CAVE_TILES, WIDTH_PATCH_TILES);
    const isKeptClosed = (x: number, y: number): boolean => x < EDGE_TILES || y < EDGE_TILES || x >= CAVE_TILES - EDGE_TILES || y >= CAVE_TILES - EDGE_TILES || isWithin(CLOSED_AROUND_MACHINE, x, y);
    const costOf = (x: number, y: number): number => isKeptClosed(x, y) ? CLOSED_COST : 1 + rock.at(x, y) * SLOWEST_ROCK_COST;
    const dig = (from: TileSpot, to: TileSpot): void => {
        for (const spot of cheapestPath(from, to, costOf)) {
            const radius = NARROWEST_TUNNEL_TILES + widths.at(spot.x, spot.y) * (WIDEST_TUNNEL_TILES - NARROWEST_TUNNEL_TILES);
            grid.carveEllipse(spot, radius, radius, CaveLetter.Floor);
        }
    };
    for (const [from, to] of tunnelsBetween(halls, random)) dig(from, to);
    for (let pocket = 0; pocket < POCKETS; pocket++) {
        const spot = {x: Math.round(random.between(2 * EDGE_TILES, CAVE_TILES - 2 * EDGE_TILES)), y: Math.round(random.between(2 * EDGE_TILES, CAVE_TILES - 2 * EDGE_TILES))};
        const radius = random.between(SMALLEST_POCKET_TILES, LARGEST_POCKET_TILES), nearest = halls.reduce((best, hall) => distanceBetween(spot, hall) < distanceBetween(spot, best) ? hall : best);
        if (isKeptClosed(spot.x, spot.y)) continue;
        grid.carveEllipse(spot, radius, radius, CaveLetter.Floor);
        dig(spot, nearest);
    }
    grid.fill(CLOSED_AROUND_MACHINE, CaveLetter.Rock);
    for (const hall of otherHalls) grid.carveEllipse(hall, hall.radiusX, hall.radiusY, CaveLetter.Plate);
    carveRoom(grid, START_HALL);
    carveRoom(grid, MACHINE_HALL);
    grid.fill(MACHINE_WALL, CaveLetter.MachineWall);
    grid.fill({left: GATE.left - 2, top: START_HALL.top, columns: GATE.columns + 4, rows: 2}, CaveLetter.Plate);
    grid.fill(GATE, CaveLetter.Base);
    for (const {x, y} of CRANKS) grid.put(x, y, CaveLetter.Base);
    const landmarks = otherHalls.map(({x, y}) => ({left: Math.round(x - LANDMARK_TILES * HALF), top: Math.round(y - LANDMARK_TILES * HALF), columns: LANDMARK_TILES, rows: LANDMARK_TILES}));
    for (const landmark of landmarks) grid.fill(landmark, CaveLetter.Base);
    grid.closeNarrowGaps();
    grid.closeUnreachable([START, BEHIND_GATE]);
    dressFloors(grid, random);
    softenRock(grid, random, isKeptClosed);
    return {grid, landmarks};
}
