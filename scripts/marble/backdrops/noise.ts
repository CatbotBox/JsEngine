import {unitHash} from "./random";

const TABLE_BITS = 8;
const TABLE_SIZE = 1 << TABLE_BITS;
const TABLE_MASK = TABLE_SIZE - 1;
const PLANE_BITS = 2 * TABLE_BITS;
const LATTICE_BITS = 18;
const LATTICE_MASK = (1 << LATTICE_BITS) - 1;
const Y_STRIDE = 57;
const Z_STRIDE = 8191;
const OCTAVE_GAIN = 0.5;
const OCTAVE_FREQUENCY = 2.03;
const OCTAVE_SHIFT = 17.3;

const lattice = Float32Array.from({length: LATTICE_MASK + 1}, (_, index) => unitHash(index & TABLE_MASK, (index >> TABLE_BITS) & TABLE_MASK, index >> PLANE_BITS));

function fade(t: number): number {
    return t * t * (3 - 2 * t);
}

export function mix(from: number, to: number, amount: number): number {
    return from + (to - from) * amount;
}

export function clamp(value: number, low: number, high: number): number {
    return value < low ? low : value > high ? high : value;
}

export function smoothstep(from: number, to: number, value: number): number {
    return fade(clamp((value - from) / (to - from), 0, 1));
}

export function noise(x: number, y: number, z: number): number {
    const cellX = Math.floor(x), cellY = Math.floor(y), cellZ = Math.floor(z);
    const u = fade(x - cellX), v = fade(y - cellY), w = fade(z - cellZ);
    const base = cellX + Math.imul(cellY, Y_STRIDE) + Math.imul(cellZ, Z_STRIDE);
    const above = base + Y_STRIDE, behind = base + Z_STRIDE, behindAbove = behind + Y_STRIDE;
    const front = mix(
        mix(lattice[base & LATTICE_MASK], lattice[(base + 1) & LATTICE_MASK], u),
        mix(lattice[above & LATTICE_MASK], lattice[(above + 1) & LATTICE_MASK], u), v);
    const back = mix(
        mix(lattice[behind & LATTICE_MASK], lattice[(behind + 1) & LATTICE_MASK], u),
        mix(lattice[behindAbove & LATTICE_MASK], lattice[(behindAbove + 1) & LATTICE_MASK], u), v);
    return mix(front, back, w);
}

export function fractalNoise(x: number, y: number, z: number, octaves: number): number {
    let sum = 0, weight = OCTAVE_GAIN, total = 0;
    for (let octave = 0; octave < octaves; octave++) {
        sum += weight * noise(x, y, z);
        total += weight;
        weight *= OCTAVE_GAIN;
        x = x * OCTAVE_FREQUENCY + OCTAVE_SHIFT;
        y = y * OCTAVE_FREQUENCY + OCTAVE_SHIFT;
        z = z * OCTAVE_FREQUENCY + OCTAVE_SHIFT;
    }
    return sum / total;
}
