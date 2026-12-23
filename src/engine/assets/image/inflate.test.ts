import {describe, expect, test} from "../../testing/harness";
import {inflate, inflateRaw} from "./inflate";
import type * as Zlib from "zlib";
import type {ZlibOptions} from "zlib";

const zlib = require("zlib") as typeof Zlib;

function expectBytesEqual(actual: Uint8Array, expected: Uint8Array): void {
    expect(actual.length).toBe(expected.length);
    let firstDifference = -1;
    for (let i = 0; i < expected.length; i++) {
        if (actual[i] !== expected[i]) {
            firstDifference = i;
            break;
        }
    }
    expect(firstDifference).toBe(-1);
}

function seededRandom(seed: number): () => number {
    let state = seed >>> 0 || 1;
    return () => {
        state ^= state << 13;
        state ^= state >>> 17;
        state ^= state << 5;
        return (state >>> 0) / 4294967296;
    };
}

function randomBytes(length: number, seed: number): Uint8Array {
    const random = seededRandom(seed);
    const bytes = new Uint8Array(length);
    for (let i = 0; i < length; i++) bytes[i] = Math.floor(random() * 256);
    return bytes;
}

function repetitiveBytes(length: number): Uint8Array {
    const bytes = new Uint8Array(length);
    bytes.fill(0x61, 0, length >> 1);
    for (let i = length >> 1; i < length; i++) bytes[i] = "abc".charCodeAt(i % 3);
    return bytes;
}

const WORDS = ["the", "engine", "renders", "to", "a", "terminal", "with", "ANSI", "escape", "codes", "and", "archetype",
    "entity", "component", "system", "mesh", "texture", "triangle", "pixel", "\n", "of", "is", "lighting", "frame"];

function textBytes(length: number, seed: number): Uint8Array {
    const random = seededRandom(seed);
    const bytes = new Uint8Array(length);
    let i = 0;
    while (i < length) {
        const word = WORDS[Math.floor(random() * WORDS.length)] + " ";
        for (let c = 0; c < word.length && i < length; c++) bytes[i++] = word.charCodeAt(c);
    }
    return bytes;
}

function scanlineBytes(width: number, height: number, seed: number): Uint8Array {
    const random = seededRandom(seed);
    const stride = width * 4 + 1;
    const bytes = new Uint8Array(stride * height);
    for (let y = 0; y < height; y++) {
        bytes[y * stride] = y % 5;
        for (let x = 0; x < width * 4; x++) {
            const smooth = ((x >> 2) * 3 + y * 2 + (x & 3) * 40) & 255;
            bytes[y * stride + 1 + x] = random() < 0.1 ? Math.floor(random() * 256) : smooth;
        }
    }
    return bytes;
}

function largeMixedBytes(): Uint8Array {
    const text = textBytes(900_000, 7);
    const noise = randomBytes(200_000, 8);
    const runs = repetitiveBytes(300_000);
    const bytes = new Uint8Array(text.length + noise.length + runs.length);
    bytes.set(text, 0);
    bytes.set(noise, text.length);
    bytes.set(runs, text.length + noise.length);
    return bytes;
}

const INPUTS: [string, Uint8Array][] = [
    ["empty", new Uint8Array(0)],
    ["repetitive", repetitiveBytes(100_000)],
    ["random 200 KB", randomBytes(200_000, 1)],
    ["text", textBytes(50_000, 2)],
    ["png scanlines", scanlineBytes(64, 64, 3)],
    ["over 1 MB", largeMixedBytes()],
];

const OPTIONS: readonly ZlibOptions[] = [
    {level: 0}, {level: 1}, {level: 6}, {level: 9},
    {strategy: zlib.constants.Z_FIXED}, {strategy: zlib.constants.Z_HUFFMAN_ONLY}, {strategy: zlib.constants.Z_RLE},
];

describe("inflate", () => {
    for (const [name, input] of INPUTS) {
        test(`decodes ${name} as zlib writes it at every level and strategy`, () => {
            for (const options of OPTIONS) expectBytesEqual(inflate(new Uint8Array(zlib.deflateSync(input, options))), input);
        });
    }

    test("inflateRaw decodes a stream without the zlib header and checksum", () => {
        const input = textBytes(50_000, 2);
        expectBytesEqual(inflateRaw(new Uint8Array(zlib.deflateRawSync(input))), input);
    });

    test("a fixed-Huffman match that overlaps its own output repeats it", () => {
        const stream = new BitWriter().bits(1, 1).bits(1, 2).code(0x30 + 65, 8).code(1, 7).code(0, 5).code(0, 7).finish();
        expectBytesEqual(inflateRaw(stream), new Uint8Array([65, 65, 65, 65]));
    });
});

class BitWriter {
    private readonly bytes: number[] = [];
    private buffer = 0;
    private count = 0;

    public bits(value: number, count: number): this {
        for (let i = 0; i < count; i++) this.bit((value >> i) & 1);
        return this;
    }

    public code(code: number, length: number): this {
        for (let i = length - 1; i >= 0; i--) this.bit((code >> i) & 1);
        return this;
    }

    public finish(): Uint8Array {
        if (this.count > 0) this.bytes.push(this.buffer);
        return new Uint8Array(this.bytes);
    }

    private bit(bit: number): void {
        this.buffer |= bit << this.count;
        if (++this.count === 8) {
            this.bytes.push(this.buffer);
            this.buffer = 0;
            this.count = 0;
        }
    }
}

const VALID = new Uint8Array(zlib.deflateSync(textBytes(5000, 4)));
const ADLER_BYTE = VALID.length - 1;

function changed(index: number, flippedBits: number): Uint8Array {
    const corrupt = VALID.slice();
    corrupt[index] ^= flippedBits;
    return corrupt;
}

function zlibHeader(method: number, flags: number): number[] {
    return [method, flags + 31 - ((method * 256 + flags) % 31)];
}

function dynamicBlock(codeLengthCount: number, codeLengths: readonly number[]): Uint8Array {
    const writer = new BitWriter().bits(1, 1).bits(2, 2).bits(0, 5).bits(0, 5).bits(codeLengthCount, 4);
    for (const length of codeLengths) writer.bits(length, 3);
    return writer.finish();
}

const CORRUPT: readonly (readonly [string, typeof inflate, Uint8Array, RegExp])[] = [
    ["a bad header checksum", inflate, changed(1, 1), /header checksum/],
    ["a preset dictionary", inflate, new Uint8Array([...zlibHeader(0x78, 0x20), 0, 0, 0, 0, 3, 0]), /FDICT/],
    ["an unsupported compression method", inflate, new Uint8Array([...zlibHeader(0x77, 0), 3, 0]), /compression method/],
    ["a wrong Adler-32", inflate, changed(ADLER_BYTE, 0xFF), /Adler-32 mismatch/],
    ["a stream cut in half", inflate, VALID.subarray(0, VALID.length >> 1), /truncated/],
    ["a stream cut in its checksum", inflate, VALID.subarray(0, VALID.length - 2), /truncated/],
    ["a stream cut in its header", inflate, VALID.subarray(0, 1), /truncated/],
    ["no bytes", inflateRaw, new Uint8Array(0), /truncated/],
    ["a stored block cut short", inflateRaw, new Uint8Array(zlib.deflateRawSync(randomBytes(1000, 5), {level: 0})).subarray(0, 500), /truncated/],
    ["a stored length that does not match its complement", inflateRaw, new Uint8Array([0x01, 0x05, 0x00, 0xFA, 0xFE, 1, 2, 3, 4, 5]), /complement/],
    ["block type 3", inflateRaw, new Uint8Array([0x07]), /block type 3/],
    ["a distance before the start", inflateRaw, new BitWriter().bits(1, 1).bits(1, 2).code(1, 7).code(0, 5).code(0, 7).finish(), /too far back/],
    ["over-subscribed code lengths", inflateRaw, dynamicBlock(15, Array(19).fill(1)), /over-subscribed/],
    ["incomplete code lengths", inflateRaw, dynamicBlock(0, [2, 0, 0, 0]), /incomplete/],
];

describe("inflate errors", () => {
    test("every kind of corrupt stream throws saying what is wrong", () => {
        for (const [name, decode, bytes, message] of CORRUPT) {
            let thrown = "nothing";
            try {
                decode(bytes);
            } catch (error) {
                thrown = (error as Error).message;
            }
            expect([name, message.test(thrown), thrown]).toEqual([name, true, thrown]);
        }
    });
});
