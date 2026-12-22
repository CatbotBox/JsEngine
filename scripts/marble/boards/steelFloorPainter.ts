import {tileAt} from "./floorTiles";
import {between, fall, fractalAt, noiseAt, rise} from "./layers";
import {mix, smoothstep} from "./noise";
import {shaded} from "./surfaceImage";
import type {SurfacePainter} from "./surfaceImage";

const HALF = 0.5;

const RIVET = {inset: 0.13, radius: 0.034, flatPart: 0.7, shine: 0.1};
const TREAD = {perTile: 7, halfLength: 0.42, halfWidth: 0.13, fade: [0.75, 1.05], shine: 0.1} as const;
const PLATE = {
    color: [0.97, 1, 1.02],
    frame: [0.008, 0.028],
    frameShade: 0.5,
    field: [0.2, 0.215],
    coarseBrush: {cells: [8, 128], seed: 31},
    fineBrush: {cells: [16, 128], seed: 33},
    brushShades: [0.93, 1.03],
    stain: {cells: [4, 4], octaves: 4, seed: 41},
    stainShades: [0.86, 1.05],
    scratch: {cells: [6, 90], seed: 47},
    scratchRange: [0.86, 0.95],
    scratchShine: 0.05,
    height: {frame: 0.9, rivet: 0.6, tread: 0.45, brush: 0.06},
} as const;

function treadAt(x: number, y: number): number {
    const cellX = Math.floor(x * TREAD.perTile), cellY = Math.floor(y * TREAD.perTile);
    const localX = x * TREAD.perTile - cellX - HALF, localY = y * TREAD.perTile - cellY - HALF;
    const leaning = (cellX + cellY) % 2 === 0 ? 1 : -1;
    const along = (localX + localY * leaning) * Math.SQRT1_2, across = (localX - localY * leaning) * Math.SQRT1_2;
    return fall(TREAD.fade, Math.hypot(along / TREAD.halfLength, across / TREAD.halfWidth));
}

export const steelPlates: SurfacePainter = (u, v) => {
    const {x, y, tone, edge} = tileAt(u, v), light = tone === 1;
    const fromRivet = Math.hypot(Math.min(x, 1 - x) - RIVET.inset, Math.min(y, 1 - y) - RIVET.inset);
    const rivet = 1 - smoothstep(RIVET.radius * RIVET.flatPart, RIVET.radius, fromRivet);
    const frame = rise(PLATE.frame, edge), field = rise(PLATE.field, edge), tread = light ? 0 : treadAt(x, y) * field;
    const brush = noiseAt(PLATE.coarseBrush, u, v) * HALF + noiseAt(PLATE.fineBrush, u, v) * HALF;
    const stain = fractalAt(PLATE.stain, u, v);
    const scratch = rise(PLATE.scratchRange, noiseAt(PLATE.scratch, u + v, v)) * PLATE.scratchShine;
    const steel = tone * between(PLATE.brushShades, light ? brush : HALF) * between(PLATE.stainShades, stain);
    const shade = steel + scratch + rivet * RIVET.shine + tread * TREAD.shine, {height} = PLATE;
    return {
        color: shaded(PLATE.color, shade * mix(PLATE.frameShade, 1, frame)),
        height: frame * height.frame + rivet * height.rivet + tread * height.tread + brush * height.brush,
    };
};
