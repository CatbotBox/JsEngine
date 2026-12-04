interface ScheduleSigma {
    readonly rotations: readonly [number, number];
    readonly shift: number;
}

const BLOCK_BYTES = 64;
const WORDS_PER_BLOCK = 16;
const ROUNDS = 64;
const BYTES_PER_WORD = 4;
const WORD_BITS = 32;
const WORD_RANGE = 2 ** WORD_BITS;
const BITS_PER_BYTE = 8;
const LENGTH_FIELD_BYTES = 8;
const PADDING_START_BYTE = 0x80;
const PADDING_START_LENGTH = 1;
const LAG_SIXTEEN = 16;
const LAG_FIFTEEN = 15;
const LAG_SEVEN = 7;
const LAG_TWO = 2;
const SCHEDULE_SIGMA_0: ScheduleSigma = {rotations: [7, 18], shift: 3};
const SCHEDULE_SIGMA_1: ScheduleSigma = {rotations: [17, 19], shift: 10};
const ROUND_SIGMA_0_ROTATIONS: readonly number[] = [2, 13, 22];
const ROUND_SIGMA_1_ROTATIONS: readonly number[] = [6, 11, 25];
const INITIAL_HASH: readonly number[] = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
const ROUND_CONSTANTS: readonly number[] = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function rotateRight(word: number, bits: number): number {
    return (word >>> bits) | (word << (WORD_BITS - bits));
}

function scheduleSigma(word: number, sigma: ScheduleSigma): number {
    return rotateRight(word, sigma.rotations[0]) ^ rotateRight(word, sigma.rotations[1]) ^ (word >>> sigma.shift);
}

function roundSigma(word: number, rotations: readonly number[]): number {
    let mixed = 0;
    for (const bits of rotations) mixed ^= rotateRight(word, bits);
    return mixed;
}

function paddedMessage(message: Uint8Array): DataView {
    const length = Math.ceil((message.length + PADDING_START_LENGTH + LENGTH_FIELD_BYTES) / BLOCK_BYTES) * BLOCK_BYTES;
    const padded = new Uint8Array(length);
    padded.set(message);
    padded[message.length] = PADDING_START_BYTE;
    const view = new DataView(padded.buffer);
    const bitLength = message.length * BITS_PER_BYTE;
    view.setUint32(length - LENGTH_FIELD_BYTES, Math.floor(bitLength / WORD_RANGE));
    view.setUint32(length - BYTES_PER_WORD, bitLength >>> 0);
    return view;
}

function compressBlock(hash: Uint32Array, schedule: Uint32Array): void {
    let [a, b, c, d, e, f, g, h] = hash;
    for (let round = 0; round < ROUNDS; round++) {
        const choice = (e & f) ^ (~e & g);
        const first = (h + roundSigma(e, ROUND_SIGMA_1_ROTATIONS) + choice + ROUND_CONSTANTS[round] + schedule[round]) >>> 0;
        const majority = (a & b) ^ (a & c) ^ (b & c);
        const second = (roundSigma(a, ROUND_SIGMA_0_ROTATIONS) + majority) >>> 0;
        h = g;
        g = f;
        f = e;
        e = (d + first) >>> 0;
        d = c;
        c = b;
        b = a;
        a = (first + second) >>> 0;
    }
    const worked = [a, b, c, d, e, f, g, h];
    for (let index = 0; index < hash.length; index++) hash[index] += worked[index];
}

export function sha256(message: Uint8Array): Uint8Array {
    const padded = paddedMessage(message);
    const hash = Uint32Array.from(INITIAL_HASH);
    const schedule = new Uint32Array(ROUNDS);
    for (let block = 0; block < padded.byteLength; block += BLOCK_BYTES) {
        for (let index = 0; index < WORDS_PER_BLOCK; index++) schedule[index] = padded.getUint32(block + index * BYTES_PER_WORD);
        for (let index = WORDS_PER_BLOCK; index < ROUNDS; index++) {
            schedule[index] = schedule[index - LAG_SIXTEEN] + scheduleSigma(schedule[index - LAG_FIFTEEN], SCHEDULE_SIGMA_0) + schedule[index - LAG_SEVEN] + scheduleSigma(schedule[index - LAG_TWO], SCHEDULE_SIGMA_1);
        }
        compressBlock(hash, schedule);
    }
    const digest = new Uint8Array(hash.length * BYTES_PER_WORD);
    const view = new DataView(digest.buffer);
    hash.forEach((word, index) => view.setUint32(index * BYTES_PER_WORD, word));
    return digest;
}
