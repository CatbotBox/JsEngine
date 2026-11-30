import {clampedFraction} from "./uiColorValue";

const HALF_UNIT = 0.5;
const UNIT = 1;
const SAMPLE_CENTRE = 0.5;
const NO_SPAN = 0;
const FIRST_SAMPLE = 0;
const NEXT_SAMPLE = 1;

export function fractionAtOffset(offsetUnits: number, extentUnits: number): number {
    const span = extentUnits - UNIT;
    if (!(span > NO_SPAN)) return clampedFraction(offsetUnits / extentUnits);
    return clampedFraction((offsetUnits - HALF_UNIT) / span);
}

export function offsetAtFraction(fraction: number, extentUnits: number): number {
    const span = extentUnits - UNIT;
    if (!(span > NO_SPAN)) return clampedFraction(fraction) * extentUnits;
    return HALF_UNIT + clampedFraction(fraction) * span;
}

export function sampleFraction(sample: number, samplesPerUnit: number, extentUnits: number): number {
    return fractionAtOffset((sample + SAMPLE_CENTRE) / samplesPerUnit, extentUnits);
}

function clampedSample(sample: number, samples: number): number {
    return Math.min(samples - 1, Math.max(FIRST_SAMPLE, sample));
}

export function sampleAtFraction(fraction: number, samplesPerUnit: number, extentUnits: number, samples: number): number {
    const target = clampedFraction(fraction);
    const below = clampedSample(Math.ceil(offsetAtFraction(target, extentUnits) * samplesPerUnit) - NEXT_SAMPLE, samples);
    const above = clampedSample(below + NEXT_SAMPLE, samples);
    const aboveMiss = Math.abs(sampleFraction(above, samplesPerUnit, extentUnits) - target);
    return aboveMiss < Math.abs(sampleFraction(below, samplesPerUnit, extentUnits) - target) ? above : below;
}
