import {mix, smoothstep, tiledCells, tiledFractal, tiledNoise} from "./noise";

export type Range = readonly [from: number, to: number];

export interface NoiseLayer {
    readonly cells: readonly [u: number, v: number];
    readonly seed: number;
}

export interface FractalLayer extends NoiseLayer {
    readonly octaves: number;
}

const HALF = 0.5;

export function between([from, to]: Range, t: number): number {
    return mix(from, to, t);
}

export function rise([from, to]: Range, value: number): number {
    return smoothstep(from, to, value);
}

export function fall(range: Range, value: number): number {
    return 1 - rise(range, value);
}

export function noiseAt({cells, seed}: NoiseLayer, u: number, v: number): number {
    return tiledNoise(u, v, cells[0], cells[1], seed);
}

export function fractalAt({cells, octaves, seed}: FractalLayer, u: number, v: number, seedOffset = 0): number {
    return tiledFractal(u, v, cells[0], cells[1], octaves, seed + seedOffset);
}

export function crackCellsAt({cells, seed}: NoiseLayer, u: number, v: number): {readonly edge: number; readonly id: number} {
    return tiledCells(u, v, cells[0], cells[1], seed);
}

export function wobbled(value: number, noise: number, reach: number): number {
    return value + (noise - HALF) * reach;
}
