import {HALF} from "@jsengine/engine/math";

const GOLDEN_RATIO_MULTIPLIER = 0x9E3779B1;
const MURMUR_FIRST_SHIFT = 16;
const MURMUR_FIRST_MULTIPLIER = 0x85EBCA6B;
const MURMUR_SECOND_SHIFT = 13;
const MURMUR_SECOND_MULTIPLIER = 0xC2B2AE35;
const MURMUR_THIRD_SHIFT = 16;
const UINT32_RANGE = 2 ** 32;
const NO_EXTENT = 0;

export function wrappedFraction(value: number): number {
    return value - Math.floor(value);
}

export function hashedFraction(index: number, salt: number): number {
    let mixed = Math.imul(index ^ salt, GOLDEN_RATIO_MULTIPLIER);
    mixed = Math.imul(mixed ^ (mixed >>> MURMUR_FIRST_SHIFT), MURMUR_FIRST_MULTIPLIER);
    mixed = Math.imul(mixed ^ (mixed >>> MURMUR_SECOND_SHIFT), MURMUR_SECOND_MULTIPLIER);
    return ((mixed ^ (mixed >>> MURMUR_THIRD_SHIFT)) >>> 0) / UINT32_RANGE;
}

export function driftedOffset(fraction: number, unitsPerSecond: number, seconds: number, extentUnits: number): number {
    if (extentUnits <= NO_EXTENT) return NO_EXTENT;
    return (wrappedFraction(fraction + unitsPerSecond * seconds / extentUnits) - HALF) * extentUnits;
}
