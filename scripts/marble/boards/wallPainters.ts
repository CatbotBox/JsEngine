import {hash, mix, smoothstep, tiledFractal, tiledNoise} from "./noise";
import {blended, gray, shaded} from "./surfaceImage";
import type {Rgb, SurfacePainter} from "./surfaceImage";

const HALF = 0.5;
const TOP_BOARDS = 2;
const TOP_WIDTH_PER_LENGTH = 0.1;
const SIDE_HEIGHT_PER_LENGTH = 0.2;
const BRASS: Rgb = [1.05, 0.84, 0.42];

interface Block {
    readonly index: number;
    readonly x: number;
    readonly edge: number;
}

function blockAt(u: number, count: number, shift: number): Block {
    const moved = u * count + shift, index = Math.floor(moved), x = moved - index;
    return {index: ((index % count) + count) % count, x, edge: Math.min(x, 1 - x) / count};
}

function footShade(v: number): number {
    return mix(0.52, 1, smoothstep(0, 0.6, v));
}

function wood(u: number, v: number, board: number, acrossCells: number): Rgb {
    const wave = tiledFractal(u, v, 4, 3, 2, 201 + board) * 0.12, grain = tiledFractal(u, v + wave, 8, acrossCells, 3, 211 + board), ring = tiledNoise(u, v + wave, 3, acrossCells * HALF, 223 + board);
    return shaded(blended([1.04, 0.98, 0.86], [0.84, 0.62, 0.42], smoothstep(0.35, 0.85, grain) * 0.6 + smoothstep(0.5, 0.9, ring) * 0.35), mix(0.93, 1.04, hash(board, 3, 227)));
}

export const woodTop: SurfacePainter = (u, v) => {
    const {index, x, edge} = blockAt(u, TOP_BOARDS, 0), joint = smoothstep(0.0006, 0.0026, edge);
    const pinX = (Math.min(x, 1 - x) - 0.07) / TOP_BOARDS, pin = Math.hypot(pinX, (v - HALF) * TOP_WIDTH_PER_LENGTH), brass = 1 - smoothstep(0.0085, 0.0105, pin), socket = 1 - smoothstep(0.0105, 0.0135, pin);
    const color = blended(shaded(wood(u, v, index, 10), mix(1, 0.6, socket)), BRASS, brass);
    return {color: shaded(color, mix(0.5, 1, joint)), height: joint * 0.8 + brass * 0.4 - socket * 0.2};
};

export const woodSide: SurfacePainter = (u, v) => {
    const {index, edge} = blockAt(u, TOP_BOARDS, 0), upper = v > HALF, seam = smoothstep(0, 0.035, Math.abs(v - HALF)), joint = smoothstep(0.0006, 0.0026, edge);
    return {color: shaded(wood(u, v, index + (upper ? 5 : 9), 14), footShade(v) * mix(0.55, 1, seam) * mix(0.6, 1, joint)), height: seam * joint};
};

const RIVETS = 8;
const PANELS = 4;

function rivetAt(u: number, distanceV: number, heightPerLength: number): number {
    const {x} = blockAt(u, RIVETS, 0);
    return Math.hypot((x - HALF) / RIVETS, distanceV * heightPerLength);
}

function brushedSteel(u: number, v: number, cells: number): Rgb {
    return shaded([0.97, 1, 1.03], mix(0.86, 1.03, tiledNoise(u, v, 12, cells, 233) * HALF + tiledNoise(u, v, 30, cells, 239) * HALF) * mix(0.93, 1.03, tiledFractal(u, v, 6, 2, 3, 241)));
}

export const steelTop: SurfacePainter = (u, v) => {
    const {edge} = blockAt(u, PANELS / 2, 0), joint = smoothstep(0.0006, 0.0028, edge), rivet = rivetAt(u, Math.abs(v - HALF) - 0.3, TOP_WIDTH_PER_LENGTH), dome = 1 - smoothstep(0.005, 0.0072, rivet);
    const groove = 1 - smoothstep(0.075, 0.11, Math.abs(v - HALF)), color = blended(brushedSteel(u, v, 40), [0.35, 0.62, 0.66], groove * 0.75);
    return {color: shaded(color, mix(0.45, 1, joint) * (1 + dome * 0.12)), height: joint * 0.8 + dome * 0.7 - groove * 0.5};
};

export const steelSide: SurfacePainter = (u, v) => {
    const {edge} = blockAt(u, PANELS, 0), joint = smoothstep(0.0008, 0.003, edge), dome = 1 - smoothstep(0.0055, 0.0078, rivetAt(u, Math.abs(v - HALF) - 0.33, SIDE_HEIGHT_PER_LENGTH));
    const panel = smoothstep(0.01, 0.014, edge) * smoothstep(0.17, 0.2, Math.min(v, 1 - v));
    return {color: shaded(brushedSteel(u, v, 40), footShade(v) * mix(0.5, 1, joint) * mix(1, 0.86, panel) * (1 + dome * 0.12)), height: joint * 0.7 + dome * 0.7 - panel * 0.4};
};

const JADE_BLOCKS = 4;

function jade(u: number, v: number, block: number, ratio: number): Rgb {
    const bend = tiledFractal(u, v, 10, Math.max(1, Math.round(10 * ratio)), 4, 251 + block), vein = 1 - smoothstep(0, 0.16, Math.abs(Math.sin((bend * 3 + hash(block, 1, 257)) * Math.PI)));
    return blended(shaded([0.93, 1, 0.97], mix(0.86, 1.05, bend) * mix(0.93, 1.03, hash(block, 7, 263))), [1.1, 1.06, 1.08], vein * 0.5);
}

export const jadeTop: SurfacePainter = (u, v) => {
    const {index, edge} = blockAt(u, JADE_BLOCKS, 0), joint = smoothstep(0.0006, 0.0034, edge), off = Math.abs(v - HALF), line = 1 - smoothstep(0.03, 0.055, Math.abs(off - 0.24));
    return {color: shaded(blended(jade(u, v, index, TOP_WIDTH_PER_LENGTH), [1.12, 0.86, 0.5], line * 0.8), mix(0.5, 1, joint)), height: joint * 0.8 - line * 0.25};
};

export const jadeSide: SurfacePainter = (u, v) => {
    const upper = v > HALF, {index, edge} = blockAt(u, JADE_BLOCKS, upper ? 0 : HALF), course = smoothstep(0, 0.05, Math.abs(v - HALF)), joint = smoothstep(0.0008, 0.0036, edge) * course;
    const line = 1 - smoothstep(0.02, 0.04, Math.abs(v - 0.88));
    return {color: shaded(blended(jade(u, v, index + (upper ? 11 : 17), SIDE_HEIGHT_PER_LENGTH), [1.12, 0.86, 0.5], line * 0.7), footShade(v) * mix(0.5, 1, joint)), height: joint * 0.8};
};

const STONE_BLOCKS = 5;

function sandstone(u: number, v: number, block: number, ratio: number): Rgb {
    const rows = Math.max(1, Math.round(48 * ratio)), rough = tiledFractal(u, v, 48, rows, 3, 271 + block), stain = tiledFractal(u, v, 8, 2, 3, 277);
    return shaded(blended([1.03, 0.99, 0.95], [0.86, 0.74, 0.7], stain * 0.6), mix(0.84, 1.06, rough) * mix(0.9, 1.05, hash(block, 5, 281)));
}

export const stoneTop: SurfacePainter = (u, v) => {
    const wobble = u + (tiledNoise(u, v, 40, 4, 283) - HALF) * 0.004, {index, edge} = blockAt(wobble, STONE_BLOCKS, 0), joint = smoothstep(0.0008, 0.0046, edge);
    const channel = 1 - smoothstep(0.05, 0.1, Math.abs(v - HALF)), dash = smoothstep(0.02, 0.026, edge);
    return {color: shaded(sandstone(u, v, index, TOP_WIDTH_PER_LENGTH), mix(0.42, 1, joint) * mix(1, 0.72, channel * dash)), height: joint * 0.9 - channel * dash * 0.4};
};

export const stoneSide: SurfacePainter = (u, v) => {
    const upper = v > 0.55, {index, edge} = blockAt(u + (tiledNoise(u, v, 40, 8, 293) - HALF) * 0.004, STONE_BLOCKS, upper ? 0 : HALF), course = smoothstep(0, 0.06, Math.abs(v - 0.55)), joint = smoothstep(0.001, 0.005, edge) * course;
    return {color: shaded(sandstone(u, v, index + (upper ? 11 : 17), SIDE_HEIGHT_PER_LENGTH), footShade(v) * mix(0.42, 1, joint)), height: joint * 0.9};
};

export const slabEdge: SurfacePainter = (u, v) => {
    const course = smoothstep(0, 0.05, Math.abs(v - 0.62)), fade = mix(0.3, 1, smoothstep(0, 0.95, v)), rough = tiledFractal(u, v, 32, 6, 3, 307);
    return {color: shaded(gray(mix(0.86, 1.04, rough)), fade * mix(0.6, 1, course)), height: course * 0.6 + rough * 0.2};
};
