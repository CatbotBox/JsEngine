import {tileAt} from "./floorTiles";
import {between, crackCellsAt, fractalAt, noiseAt, rise, wobbled} from "./layers";
import {clamp01, hash, mix} from "./noise";
import {shaded} from "./surfaceImage";
import type {SurfacePainter} from "./surfaceImage";

const FLAGSTONE = {
    color: [1.03, 0.98, 0.97],
    wobbleU: {cells: [8, 8], octaves: 2, seed: 71},
    wobbleV: {cells: [8, 8], octaves: 2, seed: 73},
    wobbleReach: 0.02,
    slabs: {cells: [5, 5], seed: 79},
    slabTones: [0.92, 1.06],
    crackSeed: 83,
    wholeShare: 0.3,
    crack: [0.012, 0.06],
    crackShade: 0.68,
    joint: [0.004, 0.034],
    jointShade: 0.5,
    chisel: {cells: [24, 24], octaves: 3, seed: 89},
    chiselShades: [0.92, 1.04],
    stain: {cells: [4, 4], octaves: 3, seed: 97},
    stainShades: [0.88, 1.06],
    pits: {cells: [40, 40], seed: 101},
    pitRange: [0.7, 0.82],
    pitDepth: 0.12,
    height: {joint: 0.9, crack: 0.45, chisel: 0.22},
} as const;

export const flagstones: SurfacePainter = (u, v) => {
    const wobbleU = wobbled(u, fractalAt(FLAGSTONE.wobbleU, u, v), FLAGSTONE.wobbleReach);
    const wobbleV = wobbled(v, fractalAt(FLAGSTONE.wobbleV, u, v), FLAGSTONE.wobbleReach);
    const {column, row, tone, edge} = tileAt(clamp01(wobbleU), clamp01(wobbleV));
    const {edge: crack, id} = crackCellsAt(FLAGSTONE.slabs, u, v);
    const cracked = hash(column, row, FLAGSTONE.crackSeed) > FLAGSTONE.wholeShare ? rise(FLAGSTONE.crack, crack) : 1;
    const joint = rise(FLAGSTONE.joint, edge), slabTone = between(FLAGSTONE.slabTones, id);
    const chisel = fractalAt(FLAGSTONE.chisel, u, v), stain = fractalAt(FLAGSTONE.stain, u, v);
    const pit = rise(FLAGSTONE.pitRange, noiseAt(FLAGSTONE.pits, u, v)) * FLAGSTONE.pitDepth;
    const shade = tone * slabTone * between(FLAGSTONE.stainShades, stain) * between(FLAGSTONE.chiselShades, chisel) - pit;
    const {height} = FLAGSTONE;
    return {
        color: shaded(FLAGSTONE.color, shade * mix(FLAGSTONE.jointShade, 1, joint) * mix(FLAGSTONE.crackShade, 1, cracked)),
        height: joint * height.joint + cracked * height.crack + chisel * height.chisel - pit,
    };
};
