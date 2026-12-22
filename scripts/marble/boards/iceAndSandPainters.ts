import {between, crackCellsAt, fall, fractalAt, noiseAt, rise, wobbled} from "./layers";
import {clamp01} from "./noise";
import {blended, shaded} from "./surfaceImage";
import type {SurfacePainter} from "./surfaceImage";

const HALF = 0.5;
const TWO_PI = 2 * Math.PI;

const CRACK = {
    bendU: {cells: [6, 6], octaves: 3, seed: 103},
    bendV: {cells: [6, 6], octaves: 3, seed: 107},
    bendReach: 0.08,
    big: {cells: [3, 3], seed: 109, width: [0, 0.035], strength: 0.9},
    small: {cells: [7, 7], seed: 113, width: [0, 0.03], strength: 0.35},
    blend: 0.6,
    height: 0.2,
} as const;
const FROST = {
    swirlU: {cells: [4, 4], octaves: 3, seed: 157},
    swirlV: {cells: [4, 4], octaves: 3, seed: 163},
    swirlReach: 0.3,
    layer: {cells: [7, 7], octaves: 5, seed: 127},
    range: [0.42, 0.8],
    blend: 0.45,
    height: 0.15,
} as const;
const ICE_COLORS = {clear: [0.42, 0.72, 0.9], frosted: [0.98, 1, 1]} as const;

export const crackedIce: SurfacePainter = (u, v) => {
    const bendU = wobbled(u, fractalAt(CRACK.bendU, u, v), CRACK.bendReach);
    const bendV = wobbled(v, fractalAt(CRACK.bendV, u, v), CRACK.bendReach);
    const big = fall(CRACK.big.width, crackCellsAt(CRACK.big, bendU, bendV).edge);
    const small = fall(CRACK.small.width, crackCellsAt(CRACK.small, bendU, bendV).edge);
    const crack = big * CRACK.big.strength + small * CRACK.small.strength;
    const swirlU = wobbled(u, fractalAt(FROST.swirlU, u, v), FROST.swirlReach);
    const swirlV = wobbled(v, fractalAt(FROST.swirlV, u, v), FROST.swirlReach);
    const frost = fractalAt(FROST.layer, swirlU, swirlV);
    const whiteness = clamp01(rise(FROST.range, frost) * FROST.blend + crack * CRACK.blend);
    return {color: blended(ICE_COLORS.clear, ICE_COLORS.frosted, whiteness), height: frost * FROST.height + crack * CRACK.height};
};

const SAND_COLORS = {damp: [0.9, 0.82, 0.7], dry: [1, 0.98, 0.9]} as const;
const SAND = {
    dunes: 5,
    drift: {cells: [4, 4], octaves: 3, seed: 131},
    driftTurns: 3.2,
    driftBlend: 0.6,
    duneFade: {cells: [3, 3], octaves: 2, seed: 139},
    duneFadeRange: [0.42, 0.62],
    duneBlend: 0.4,
    grain: {cells: [128, 128], seed: 137},
    grainShades: [0.84, 1.06],
    clump: {cells: [28, 28], octaves: 3, seed: 151},
    clumpShades: [0.93, 1.03],
    height: {dune: 0.4, clump: 0.2, grain: 0.05},
} as const;

export const drySand: SurfacePainter = (u, v) => {
    const drift = fractalAt(SAND.drift, u, v), dune = HALF + HALF * Math.sin((v * SAND.dunes + drift * SAND.driftTurns) * TWO_PI);
    const faded = dune * rise(SAND.duneFadeRange, fractalAt(SAND.duneFade, u, v));
    const grain = noiseAt(SAND.grain, u, v), clump = fractalAt(SAND.clump, u, v), {height} = SAND;
    const color = blended(SAND_COLORS.damp, SAND_COLORS.dry, clamp01(drift * SAND.driftBlend + faded * SAND.duneBlend));
    return {
        color: shaded(color, between(SAND.grainShades, grain) * between(SAND.clumpShades, clump)),
        height: faded * height.dune + clump * height.clump + grain * height.grain,
    };
};
