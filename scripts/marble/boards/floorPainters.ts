import {clamp01, hash, mix, smoothstep, tiledCells, tiledFractal, tiledNoise} from "./noise";
import {blended, gray, shaded} from "./surfaceImage";
import type {Rgb, SurfacePainter, SurfacePoint} from "./surfaceImage";

const TILES = 2;
const DARK_TILE = 0.84;
const HALF = 0.5;
const TWO_PI = 2 * Math.PI;

interface TilePoint {
    readonly column: number;
    readonly row: number;
    readonly x: number;
    readonly y: number;
    readonly tone: number;
    readonly edge: number;
}

function tileAt(u: number, v: number): TilePoint {
    const column = Math.floor(u * TILES), row = Math.floor(v * TILES), x = u * TILES - column, y = v * TILES - row;
    return {column, row, x, y, tone: (column + row) % TILES === 0 ? 1 : DARK_TILE, edge: Math.min(x, 1 - x, y, 1 - y)};
}

const PLANKS = 4;
const PLANK_GRAIN_CELLS = 6;
const PLANK_GRAIN_ACROSS = 96;

export const paintedParquet: SurfacePainter = (u, v) => {
    const {column, row, x, y, tone, edge} = tileAt(u, v), turned = (column + row) % TILES === 1;
    const along = turned ? v : u, across = turned ? u : v, acrossTile = turned ? x : y, plank = Math.floor(acrossTile * PLANKS), inPlank = acrossTile * PLANKS - plank;
    const plankTone = mix(0.94, 1.03, hash(plank + column * PLANKS, row, 11));
    const grain = tiledFractal(along, across, PLANK_GRAIN_CELLS, PLANK_GRAIN_ACROSS, 2, 21 + plank);
    const seam = smoothstep(0, 0.07, Math.min(inPlank, 1 - inPlank)), border = smoothstep(0.004, 0.024, edge);
    const worn = smoothstep(0.62, 0.8, tiledFractal(u, v, 5, 5, 4, 5)) * 0.35;
    const color = blended(gray(tone * plankTone * mix(0.9, 1.04, grain)), [1, 0.93, 0.84], worn * 0.4);
    return {color: shaded(color, mix(0.86, 1, seam) * mix(0.72, 1, border)), height: mix(0, 0.26, seam) + border * 0.4 + grain * 0.08};
};

const RIVET_INSET = 0.13;
const RIVET_RADIUS = 0.034;
const TREADS = 7;

function treadAt(x: number, y: number): number {
    const cellX = Math.floor(x * TREADS), cellY = Math.floor(y * TREADS), localX = x * TREADS - cellX - HALF, localY = y * TREADS - cellY - HALF;
    const leaning = (cellX + cellY) % 2 === 0 ? 1 : -1, along = (localX + localY * leaning) * Math.SQRT1_2, across = (localX - localY * leaning) * Math.SQRT1_2;
    return 1 - smoothstep(0.75, 1.05, Math.hypot(along / 0.42, across / 0.13));
}

export const steelPlates: SurfacePainter = (u, v) => {
    const {x, y, tone, edge} = tileAt(u, v), light = tone === 1;
    const rivet = Math.hypot(Math.min(x, 1 - x) - RIVET_INSET, Math.min(y, 1 - y) - RIVET_INSET), dome = 1 - smoothstep(RIVET_RADIUS * 0.7, RIVET_RADIUS, rivet);
    const frame = smoothstep(0.008, 0.028, edge), field = smoothstep(0.2, 0.215, edge);
    const tread = light ? 0 : treadAt(x, y) * field, brushed = tiledNoise(u, v, 8, 128, 31) * HALF + tiledNoise(u, v, 16, 128, 33) * HALF;
    const stain = tiledFractal(u, v, 4, 4, 4, 41), scratch = smoothstep(0.86, 0.95, tiledNoise(u + v, v, 6, 90, 47)) * 0.05;
    const shade = tone * mix(0.93, 1.03, light ? brushed : HALF) * mix(0.86, 1.05, stain) + scratch + dome * 0.1 + tread * 0.1;
    return {color: shaded([0.97, 1, 1.02], shade * mix(0.5, 1, frame)), height: frame * 0.9 + dome * 0.6 + tread * 0.45 + brushed * 0.06};
};

const INLAY_HALF = 0.105;

export const inlaidStone: SurfacePainter = (u, v) => {
    const {column, row, x, y, tone, edge} = tileAt(u, v), cornerX = Math.min(x, 1 - x), cornerY = Math.min(y, 1 - y), corner = cornerX + cornerY;
    const inlaid = corner < INLAY_HALF, distance = inlaid ? INLAY_HALF - corner : Math.min(edge, (corner - INLAY_HALF) * Math.SQRT1_2), joint = smoothstep(0.004, 0.022, distance);
    if (inlaid) return {color: shaded([0.92, 1.25, 1.08], mix(0.62, 0.95, joint)), height: joint * 0.7};
    const bend = tiledFractal(u, v, 3, 3, 4, 61), vein = Math.abs(Math.sin((bend * 5 + hash(column, row, 63)) * TWO_PI * HALF));
    const streak = (1 - smoothstep(0, 0.13, vein)) * 0.16, cloud = tiledFractal(u, v, 4, 4, 4, 65);
    const color = blended(gray(tone * mix(0.88, 1.04, cloud)), [1.12, 1, 1.14], streak * 2);
    return {color: shaded(color, mix(0.62, 1, joint)), height: joint * 0.8};
};

const SLAB_CELLS = 5;

export const flagstones: SurfacePainter = (u, v) => {
    const wobbleU = u + (tiledFractal(u, v, 8, 8, 2, 71) - HALF) * 0.02, wobbleV = v + (tiledFractal(u, v, 8, 8, 2, 73) - HALF) * 0.02;
    const {column, row, tone, edge} = tileAt(clamp01(wobbleU), clamp01(wobbleV)), {edge: crack, id} = tiledCells(u, v, SLAB_CELLS, SLAB_CELLS, 79);
    const cracked = hash(column, row, 83) > 0.3 ? smoothstep(0.012, 0.06, crack) : 1, joint = smoothstep(0.004, 0.034, edge);
    const chisel = tiledFractal(u, v, 24, 24, 3, 89), stain = tiledFractal(u, v, 4, 4, 3, 97), slabTone = mix(0.92, 1.06, id);
    const pit = smoothstep(0.7, 0.82, tiledNoise(u, v, 40, 40, 101)) * 0.12;
    const warm: Rgb = [1.03, 0.98, 0.97], shade = tone * slabTone * mix(0.88, 1.06, stain) * mix(0.92, 1.04, chisel) - pit;
    return {color: shaded(warm, shade * mix(0.5, 1, joint) * mix(0.68, 1, cracked)), height: joint * 0.9 + cracked * 0.45 + chisel * 0.22 - pit};
};

export const crackedIce: SurfacePainter = (u, v): SurfacePoint => {
    const bendU = u + (tiledFractal(u, v, 6, 6, 3, 103) - HALF) * 0.08, bendV = v + (tiledFractal(u, v, 6, 6, 3, 107) - HALF) * 0.08;
    const big = tiledCells(bendU, bendV, 3, 3, 109).edge, small = tiledCells(bendU, bendV, 7, 7, 113).edge;
    const crack = (1 - smoothstep(0, 0.035, big)) * 0.9 + (1 - smoothstep(0, 0.03, small)) * 0.35, swirlU = u + (tiledFractal(u, v, 4, 4, 3, 157) - HALF) * 0.3, swirlV = v + (tiledFractal(u, v, 4, 4, 3, 163) - HALF) * 0.3, frost = tiledFractal(swirlU, swirlV, 7, 7, 5, 127);
    const color = blended([0.42, 0.72, 0.9], [0.98, 1, 1], clamp01(smoothstep(0.42, 0.8, frost) * 0.45 + crack * 0.6));
    return {color, height: frost * 0.15 + crack * 0.2};
};

const DUNES = 5;

export const drySand: SurfacePainter = (u, v): SurfacePoint => {
    const drift = tiledFractal(u, v, 4, 4, 3, 131), dune = HALF + HALF * Math.sin((v * DUNES + drift * 3.2) * TWO_PI), faded = dune * smoothstep(0.42, 0.62, tiledFractal(u, v, 3, 3, 2, 139));
    const grain = tiledNoise(u, v, 128, 128, 137), clump = tiledFractal(u, v, 28, 28, 3, 151);
    const color = blended([0.9, 0.82, 0.7], [1, 0.98, 0.9], clamp01(drift * 0.6 + faded * 0.4));
    return {color: shaded(color, mix(0.84, 1.06, grain) * mix(0.93, 1.03, clump)), height: faded * 0.4 + clump * 0.2 + grain * 0.05};
};
