const ENTITY_MULTIPLIER = 0x9E3779B1;
const TICK_MULTIPLIER = 0x85EBCA77;
const FIRST_MIX_SHIFT = 16;
const FIRST_MIX_MULTIPLIER = 0x7FEB352D;
const SECOND_MIX_SHIFT = 15;
const SECOND_MIX_MULTIPLIER = 0x846CA68B;
const THIRD_MIX_SHIFT = 16;
const UINT32_RANGE = 2 ** 32;

export function seededNoiseOf(seed: number, entity: number, tick: number): number {
    let mixed = seed ^ Math.imul(entity, ENTITY_MULTIPLIER) ^ Math.imul(tick, TICK_MULTIPLIER);
    mixed = Math.imul(mixed ^ (mixed >>> FIRST_MIX_SHIFT), FIRST_MIX_MULTIPLIER);
    mixed = Math.imul(mixed ^ (mixed >>> SECOND_MIX_SHIFT), SECOND_MIX_MULTIPLIER);
    return ((mixed ^ (mixed >>> THIRD_MIX_SHIFT)) >>> 0) / UINT32_RANGE;
}
