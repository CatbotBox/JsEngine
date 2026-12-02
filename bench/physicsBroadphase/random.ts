const UINT32_RANGE = 0x100000000;
const FULL_TURN_RAD = 2 * Math.PI;
const X = 0, Y = 1, Z = 2;

export type Random = () => number;

export function seededRandom(seed: number): Random {
    let s = seed >>> 0;
    return () => {
        s ^= s << 13;
        s >>>= 0;
        s ^= s >>> 17;
        s ^= s << 5;
        s >>>= 0;
        return s / UINT32_RANGE;
    };
}

export function between(random: Random, min: number, max: number): number {
    return min + random() * (max - min);
}

export function randomUnitVectorInto(random: Random, out: Float64Array): Float64Array {
    const z = between(random, -1, 1);
    const angle = random() * FULL_TURN_RAD;
    const planar = Math.sqrt(1 - z * z);
    out[X] = Math.cos(angle) * planar;
    out[Y] = Math.sin(angle) * planar;
    out[Z] = z;
    return out;
}
