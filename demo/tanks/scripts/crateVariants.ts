import {seededNoiseOf} from "./seededNoise";

export const CRATE_VARIANTS = 4;

const VARIANT_SEED = 41;
const COLUMN_KEY = 1024;
const NO_TICK = 0;

export function crateVariantAt(xUnits: number, yUnits: number): number {
    return Math.floor(seededNoiseOf(VARIANT_SEED, Math.round(xUnits) * COLUMN_KEY + Math.round(yUnits), NO_TICK) * CRATE_VARIANTS);
}
