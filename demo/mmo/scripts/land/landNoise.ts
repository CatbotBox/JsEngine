const COLUMN_MULTIPLIER = 0x27d4eb2d;
const ROW_MULTIPLIER = 0x165667b1;
const SEED_MULTIPLIER = 0x9e3779b1;
const MIX_MULTIPLIER = 0x85ebca6b;
const FIRST_SHIFT = 15;
const SECOND_SHIFT = 13;
const UINT32_RANGE = 2 ** 32;
const SMOOTH_A = 3;
const SMOOTH_B = 2;

export function chanceAt(column: number, row: number, seed: number): number {
    let mixed = Math.imul(column, COLUMN_MULTIPLIER) ^ Math.imul(row, ROW_MULTIPLIER) ^ Math.imul(seed, SEED_MULTIPLIER);
    mixed = Math.imul(mixed ^ mixed >>> FIRST_SHIFT, MIX_MULTIPLIER);
    return ((mixed ^ mixed >>> SECOND_SHIFT) >>> 0) / UINT32_RANGE;
}

function smooth(share: number): number {
    return share * share * (SMOOTH_A - SMOOTH_B * share);
}

export function landNoise(x: number, y: number, seed: number): number {
    const column = Math.floor(x), row = Math.floor(y), right = smooth(x - column), down = smooth(y - row);
    const upper = chanceAt(column, row, seed) * (1 - right) + chanceAt(column + 1, row, seed) * right;
    const lower = chanceAt(column, row + 1, seed) * (1 - right) + chanceAt(column + 1, row + 1, seed) * right;
    return upper * (1 - down) + lower * down;
}
