import {TILES, tileAt} from "./floorTiles";
import {between, fall, fractalAt, rise} from "./layers";
import {hash, mix} from "./noise";
import {blended, gray, shaded} from "./surfaceImage";
import type {SurfacePainter} from "./surfaceImage";

const HALF = 0.5;
const TWO_PI = 2 * Math.PI;

const PARQUET = {
    planks: 4,
    plankTones: [0.94, 1.03],
    plankSeed: 11,
    grain: {cells: [6, 96], octaves: 2, seed: 21},
    grainShades: [0.9, 1.04],
    seam: [0, 0.07],
    seamShade: 0.86,
    border: [0.004, 0.024],
    borderShade: 0.72,
    wear: {cells: [5, 5], octaves: 4, seed: 5},
    wearRange: [0.62, 0.8],
    wearStrength: 0.35,
    wearBlend: 0.4,
    wornColor: [1, 0.93, 0.84],
    height: {seam: 0.26, border: 0.4, grain: 0.08},
} as const;

export const paintedParquet: SurfacePainter = (u, v) => {
    const {column, row, x, y, tone, edge} = tileAt(u, v), turned = (column + row) % TILES === 1;
    const along = turned ? v : u, across = turned ? u : v, acrossTile = turned ? x : y;
    const plank = Math.floor(acrossTile * PARQUET.planks), inPlank = acrossTile * PARQUET.planks - plank;
    const plankTone = between(PARQUET.plankTones, hash(plank + column * PARQUET.planks, row, PARQUET.plankSeed));
    const grain = fractalAt(PARQUET.grain, along, across, plank);
    const seam = rise(PARQUET.seam, Math.min(inPlank, 1 - inPlank)), border = rise(PARQUET.border, edge);
    const worn = rise(PARQUET.wearRange, fractalAt(PARQUET.wear, u, v)) * PARQUET.wearStrength;
    const wood = gray(tone * plankTone * between(PARQUET.grainShades, grain));
    const color = blended(wood, PARQUET.wornColor, worn * PARQUET.wearBlend);
    return {
        color: shaded(color, mix(PARQUET.seamShade, 1, seam) * mix(PARQUET.borderShade, 1, border)),
        height: mix(0, PARQUET.height.seam, seam) + border * PARQUET.height.border + grain * PARQUET.height.grain,
    };
};

const INLAY = {size: 0.105, color: [0.92, 1.25, 1.08], shades: [0.62, 0.95], height: 0.7} as const;
const MARBLED = {
    joint: [0.004, 0.022],
    jointShade: 0.62,
    bend: {cells: [3, 3], octaves: 4, seed: 61},
    bendTurns: 5,
    veinSeed: 63,
    vein: [0, 0.13],
    veinStrength: 0.16,
    veinBlend: 2,
    veinColor: [1.12, 1, 1.14],
    cloud: {cells: [4, 4], octaves: 4, seed: 65},
    cloudShades: [0.88, 1.04],
    height: 0.8,
} as const;

export const inlaidStone: SurfacePainter = (u, v) => {
    const {column, row, x, y, tone, edge} = tileAt(u, v), corner = Math.min(x, 1 - x) + Math.min(y, 1 - y);
    const inlaid = corner < INLAY.size;
    const distance = inlaid ? INLAY.size - corner : Math.min(edge, (corner - INLAY.size) * Math.SQRT1_2);
    const joint = rise(MARBLED.joint, distance);
    if (inlaid) return {color: shaded(INLAY.color, between(INLAY.shades, joint)), height: joint * INLAY.height};
    const turns = fractalAt(MARBLED.bend, u, v) * MARBLED.bendTurns + hash(column, row, MARBLED.veinSeed);
    const streak = fall(MARBLED.vein, Math.abs(Math.sin(turns * TWO_PI * HALF))) * MARBLED.veinStrength;
    const stone = gray(tone * between(MARBLED.cloudShades, fractalAt(MARBLED.cloud, u, v)));
    const color = blended(stone, MARBLED.veinColor, streak * MARBLED.veinBlend);
    return {color: shaded(color, mix(MARBLED.jointShade, 1, joint)), height: joint * MARBLED.height};
};
