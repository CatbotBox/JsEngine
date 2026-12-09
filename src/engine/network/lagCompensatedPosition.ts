const NO_UNITS = 0;
const X = 0;
const Y = 1;
const Z = 2;

export class LagCompensatedPosition {
    public x = NO_UNITS;
    public y = NO_UNITS;
    public z = NO_UNITS;

    public copyFrom(values: ArrayLike<number>, start: number): void {
        this.x = values[start + X];
        this.y = values[start + Y];
        this.z = values[start + Z];
    }

    public lerpBetween(older: ArrayLike<number>, olderStart: number, newer: ArrayLike<number>, newerStart: number, blend: number): void {
        const olderX = older[olderStart + X], olderY = older[olderStart + Y], olderZ = older[olderStart + Z];
        this.x = olderX + (newer[newerStart + X] - olderX) * blend;
        this.y = olderY + (newer[newerStart + Y] - olderY) * blend;
        this.z = olderZ + (newer[newerStart + Z] - olderZ) * blend;
    }
}
