const LATTICE_X_MULTIPLIER = 0x27d4eb2d;
const LATTICE_Y_MULTIPLIER = 0x165667b1;
const SEED_MULTIPLIER = 0x9e3779b1;
const MIX_MULTIPLIER = 0x85ebca6b;
const UINT32_RANGE = 2 ** 32;
const OCTAVE_GAIN = 0.5;
const OCTAVE_SCALE = 2;

export function hashed(x: number, y: number, seed: number): number {
    let mixed = Math.imul(x, LATTICE_X_MULTIPLIER) ^ Math.imul(y, LATTICE_Y_MULTIPLIER) ^ Math.imul(seed, SEED_MULTIPLIER);
    mixed = Math.imul(mixed ^ mixed >>> 15, MIX_MULTIPLIER);
    return ((mixed ^ mixed >>> 13) >>> 0) / UINT32_RANGE;
}

function eased(value: number): number {
    return value * value * (3 - 2 * value);
}

function wrapped(value: number, period: number): number {
    return (value % period + period) % period;
}

export function tilingNoise(x: number, y: number, periodX: number, periodY: number, seed: number): number {
    const left = Math.floor(x), top = Math.floor(y), alongX = eased(x - left), alongY = eased(y - top);
    const corner = (dx: number, dy: number): number => hashed(wrapped(left + dx, periodX), wrapped(top + dy, periodY), seed);
    const upper = corner(0, 0) + (corner(1, 0) - corner(0, 0)) * alongX, lower = corner(0, 1) + (corner(1, 1) - corner(0, 1)) * alongX;
    return upper + (lower - upper) * alongY;
}

export function cloudNoise(x: number, y: number, periodX: number, periodY: number, octaves: number, seed: number): number {
    let sum = 0, weight = 0, gain = 1, scale = 1;
    for (let octave = 0; octave < octaves; octave++, gain *= OCTAVE_GAIN, scale *= OCTAVE_SCALE) {
        sum += tilingNoise(x * scale, y * scale, periodX * scale, periodY * scale, seed + octave) * gain;
        weight += gain;
    }
    return sum / weight;
}
