const MULBERRY_STEP = 0x6D2B79F5;
const MULBERRY_ODD = 61;
const UINT32_RANGE = 4294967296;
const HASH_X = 0x27D4EB2D;
const HASH_Y = 0x165667B1;
const HASH_Z = 0x9E3779B1;
const HASH_MIX = 0x85EBCA6B;
const TWO_PI = 2 * Math.PI;

export function hashOf(x: number, y: number, z: number): number {
    let hash = Math.imul(x, HASH_X) ^ Math.imul(y, HASH_Y) ^ Math.imul(z, HASH_Z);
    hash = Math.imul(hash ^ (hash >>> 15), HASH_MIX);
    hash = Math.imul(hash ^ (hash >>> 13), HASH_X);
    return (hash ^ (hash >>> 16)) >>> 0;
}

export function unitHash(x: number, y: number, z: number): number {
    return hashOf(x, y, z) / UINT32_RANGE;
}

export class Random {
    public x = 0;
    public y = 0;
    public z = 0;

    public constructor(private state: number) {}

    public reseed(state: number): void {
        this.state = state;
    }

    public next(): number {
        this.state = (this.state + MULBERRY_STEP) | 0;
        let mixed = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
        mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), MULBERRY_ODD | mixed)) ^ mixed;
        return ((mixed ^ (mixed >>> 14)) >>> 0) / UINT32_RANGE;
    }

    public between(low: number, high: number): number {
        return low + (high - low) * this.next();
    }

    public pointOnSphere(): void {
        const height = 2 * this.next() - 1;
        const azimuth = TWO_PI * this.next();
        const ring = Math.sqrt(Math.max(0, 1 - height * height));
        this.x = ring * Math.cos(azimuth);
        this.y = height;
        this.z = ring * Math.sin(azimuth);
    }
}
