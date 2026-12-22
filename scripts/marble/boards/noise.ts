const HASH_X = 374761393;
const HASH_Y = 668265263;
const HASH_SEED = 2246822519;
const HASH_MIX = 1274126177;
const HASH_SHIFT = 13;
const HASH_FINAL_SHIFT = 16;
const UINT32_RANGE = 4294967296;
const SMOOTH_A = 3;
const SMOOTH_B = 2;
const OCTAVE_GAIN = 0.5;
const OCTAVE_LACUNARITY = 2;

export function hash(x: number, y: number, seed: number): number {
    let h = Math.imul(x, HASH_X) ^ Math.imul(y, HASH_Y) ^ Math.imul(seed, HASH_SEED);
    h = Math.imul(h ^ (h >>> HASH_SHIFT), HASH_MIX);
    return ((h ^ (h >>> HASH_FINAL_SHIFT)) >>> 0) / UINT32_RANGE;
}

export function mix(a: number, b: number, t: number): number {
    return a + (b - a) * t;
}

export function clamp01(value: number): number {
    return Math.max(0, Math.min(1, value));
}

export function smoothstep(low: number, high: number, value: number): number {
    const t = clamp01((value - low) / (high - low));
    return t * t * (SMOOTH_A - SMOOTH_B * t);
}

function wrapped(value: number, period: number): number {
    return ((value % period) + period) % period;
}

export function tiledNoise(u: number, v: number, cellsU: number, cellsV: number, seed: number): number {
    const x = u * cellsU, y = v * cellsV, x0 = Math.floor(x), y0 = Math.floor(y);
    const tx = smoothstep(0, 1, x - x0), ty = smoothstep(0, 1, y - y0);
    const at = (cellX: number, cellY: number): number => hash(wrapped(cellX, cellsU), wrapped(cellY, cellsV), seed);
    return mix(mix(at(x0, y0), at(x0 + 1, y0), tx), mix(at(x0, y0 + 1), at(x0 + 1, y0 + 1), tx), ty);
}

export function tiledFractal(u: number, v: number, cellsU: number, cellsV: number, octaves: number, seed: number): number {
    let sum = 0, weight = 1, total = 0;
    for (let octave = 0, scale = 1; octave < octaves; octave++, scale *= OCTAVE_LACUNARITY) {
        sum += tiledNoise(u, v, cellsU * scale, cellsV * scale, seed + octave) * weight;
        total += weight;
        weight *= OCTAVE_GAIN;
    }
    return sum / total;
}

export function tiledCells(u: number, v: number, cellsU: number, cellsV: number, seed: number): {readonly edge: number; readonly id: number} {
    const x = u * cellsU, y = v * cellsV, x0 = Math.floor(x), y0 = Math.floor(y);
    let nearest = Number.POSITIVE_INFINITY, second = Number.POSITIVE_INFINITY, id = 0;
    for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
            const cellX = wrapped(x0 + dx, cellsU), cellY = wrapped(y0 + dy, cellsV);
            const distance = Math.hypot(x0 + dx + hash(cellX, cellY, seed) - x, y0 + dy + hash(cellX, cellY, seed + 1) - y);
            if (distance < nearest) {
                second = nearest;
                nearest = distance;
                id = hash(cellX, cellY, seed + 2);
            } else if (distance < second) second = distance;
        }
    }
    return {edge: second - nearest, id};
}
