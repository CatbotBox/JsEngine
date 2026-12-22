const EMPTY_TAIL = 0;

export function grownFloat64(from: Float64Array, length: number): Float64Array<ArrayBuffer> {
    const grown = new Float64Array(length);
    grown.set(from);
    return grown;
}

export function grownInt32(from: Int32Array, length: number, tailFill: number = EMPTY_TAIL): Int32Array<ArrayBuffer> {
    const grown = new Int32Array(length).fill(tailFill, from.length);
    grown.set(from);
    return grown;
}

export function grownUint32(from: Uint32Array, length: number): Uint32Array<ArrayBuffer> {
    const grown = new Uint32Array(length);
    grown.set(from);
    return grown;
}

export function grownUint8(from: Uint8Array, length: number): Uint8Array<ArrayBuffer> {
    const grown = new Uint8Array(length);
    grown.set(from);
    return grown;
}
