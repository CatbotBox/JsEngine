const ADLER_MODULUS = 65521;
const ADLER_CHUNK = 3000;
const ADLER_UNROLL = 8;

export const LENGTH_BASE: readonly number[] = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
export const LENGTH_EXTRA: readonly number[] = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
export const DISTANCE_BASE: readonly number[] = [
    1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145,
    8193, 12289, 16385, 24577,
];
export const DISTANCE_EXTRA: readonly number[] = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];

export function adler32(data: Uint8Array): number {
    let a = 1, b = 0, i = 0;
    const end = data.length;
    while (i < end) {
        const chunkEnd = Math.min(i + ADLER_CHUNK, end);
        const unrolledEnd = chunkEnd - (ADLER_UNROLL - 1);
        for (; i < unrolledEnd; i += ADLER_UNROLL) {
            a += data[i]; b += a;
            a += data[i + 1]; b += a;
            a += data[i + 2]; b += a;
            a += data[i + 3]; b += a;
            a += data[i + 4]; b += a;
            a += data[i + 5]; b += a;
            a += data[i + 6]; b += a;
            a += data[i + 7]; b += a;
        }
        for (; i < chunkEnd; i++) {
            a += data[i];
            b += a;
        }
        a %= ADLER_MODULUS;
        b %= ADLER_MODULUS;
    }
    return ((b << 16) | a) >>> 0;
}
