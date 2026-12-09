const INITIAL_SLOT_CAPACITY = 256;
const GROWTH_FACTOR = 2;
const ROTATION_FLOATS = 4;
const NOTHING_WRITTEN = NaN;
const X = 0, Y = 1, Z = 2, W = 3;

export class ExactRotations {
    private exact: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY * ROTATION_FLOATS).fill(NOTHING_WRITTEN);

    public ensureCapacity(slotEnd: number): void {
        const capacity = this.exact.length / ROTATION_FLOATS;
        if (slotEnd <= capacity) return;
        const grown = new Float64Array(Math.max(slotEnd, capacity * GROWTH_FACTOR) * ROTATION_FLOATS).fill(NOTHING_WRITTEN);
        grown.set(this.exact);
        this.exact = grown;
    }

    public isLastWrittenAt(slot: number, rotations: Float32Array, offset: number): boolean {
        const s = slot * ROTATION_FLOATS, exact = this.exact;
        return Math.fround(exact[s + X]) === rotations[offset + X] && Math.fround(exact[s + Y]) === rotations[offset + Y]
            && Math.fround(exact[s + Z]) === rotations[offset + Z] && Math.fround(exact[s + W]) === rotations[offset + W];
    }

    public x(slot: number): number {
        return this.exact[slot * ROTATION_FLOATS + X];
    }

    public y(slot: number): number {
        return this.exact[slot * ROTATION_FLOATS + Y];
    }

    public z(slot: number): number {
        return this.exact[slot * ROTATION_FLOATS + Z];
    }

    public w(slot: number): number {
        return this.exact[slot * ROTATION_FLOATS + W];
    }

    public writeAt(slot: number, x: number, y: number, z: number, w: number, rotations: Float32Array, offset: number): void {
        const s = slot * ROTATION_FLOATS, exact = this.exact;
        exact[s + X] = x;
        exact[s + Y] = y;
        exact[s + Z] = z;
        exact[s + W] = w;
        rotations[offset + X] = x;
        rotations[offset + Y] = y;
        rotations[offset + Z] = z;
        rotations[offset + W] = w;
    }
}
