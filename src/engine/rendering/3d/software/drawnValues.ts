const GROWTH_FACTOR = 2;

export function sameValues(a: ArrayLike<number>, aStart: number, b: ArrayLike<number>, bStart: number, count: number): boolean {
    for (let i = 0; i < count; i++) if (a[aStart + i] !== b[bStart + i]) return false;
    return true;
}

export function withRoomFor(values: Float32Array<ArrayBuffer>, count: number): Float32Array<ArrayBuffer> {
    if (count <= values.length) return values;
    const grown = new Float32Array(Math.max(count, values.length * GROWTH_FACTOR));
    grown.set(values);
    return grown;
}
