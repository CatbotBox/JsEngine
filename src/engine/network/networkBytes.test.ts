import {describe, expect, test} from "../testing/harness";
import {MAX_VARINT, MIN_VARINT, NetworkByteReader, NetworkByteWriter, unzigzagOf, zigzagOf} from "./networkBytes";
import {MalformedNetworkMessageError} from "./networkMessages";

const LABEL = "test bytes";
const VARUINTS = [0, 1, 127, 128, 300, 0xffffffff, Number.MAX_SAFE_INTEGER];
const VARINTS = [0, -1, 1, -64, 64, -300, MIN_VARINT, MAX_VARINT];
const TOO_LONG_VARUINT = [0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x01];
const ABOVE_SAFE_VARUINT = [0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x7f];
const TEXT = "arène";

function readerOf(bytes: Uint8Array | readonly number[]): NetworkByteReader {
    const reader = new NetworkByteReader(LABEL);
    reader.reset(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
    return reader;
}

describe("network bytes", () => {
    test("zigzag maps small magnitudes of either sign to small numbers", () => {
        expect([0, -1, 1, -2, 2].map(zigzagOf)).toEqual([0, 1, 2, 3, 4]);
        for (const value of VARINTS) expect(unzigzagOf(zigzagOf(value))).toBe(value);
    });

    test("varuints are little-endian base-128 and survive a round trip up to the largest safe integer", () => {
        const writer = new NetworkByteWriter();
        writer.varuint(300);
        expect(Array.from(writer.bytes())).toEqual([0xac, 0x02]);
        writer.reset();
        for (const value of VARUINTS) writer.varuint(value);
        for (const value of VARINTS) writer.varint(value);
        const reader = readerOf(writer.bytes());
        expect(VARUINTS.map(() => reader.varuint())).toEqual(VARUINTS);
        expect(VARINTS.map(() => reader.varint())).toEqual(VARINTS);
        reader.finish();
    });

    test("u8, u32, f32 and strings round trip, little-endian", () => {
        const writer = new NetworkByteWriter(1);
        writer.u8(0xab);
        writer.u32(0x04030201);
        writer.f32(-1.5);
        writer.string(TEXT);
        const bytes = writer.bytes();
        expect(Array.from(bytes.subarray(0, 5))).toEqual([0xab, 1, 2, 3, 4]);
        const reader = readerOf(bytes);
        expect([reader.u8(), reader.u32(), reader.f32(), reader.string()]).toEqual([0xab, 0x04030201, -1.5, TEXT]);
        expect(reader.remaining).toBe(0);
    });

    test("writing values outside a field's range throws", () => {
        const writer = new NetworkByteWriter();
        expect(() => writer.u8(256)).toThrow("a u8 must be an integer from 0 to 255, got 256");
        expect(() => writer.varuint(-1)).toThrow("a varuint must be a non-negative safe integer, got -1");
        expect(() => writer.varint(0.5)).toThrow(`a varint must be an integer from ${MIN_VARINT} to ${MAX_VARINT}, got 0.5`);
        expect(() => writer.varint(MAX_VARINT + 1)).toThrow(`got ${MAX_VARINT + 1}`);
        expect(zigzagOf(MIN_VARINT)).toBe(Number.MAX_SAFE_INTEGER);
    });

    test("truncation, overlong varuints and trailing bytes are malformed", () => {
        expect(() => readerOf([1, 2]).u32()).toThrow(MalformedNetworkMessageError);
        expect(() => readerOf([1, 2]).u32()).toThrow(`a 2-byte ${LABEL} is truncated at byte 0`);
        expect(() => readerOf(TOO_LONG_VARUINT).varuint()).toThrow(`a 9-byte ${LABEL} holds a varuint longer than 8 bytes`);
        expect(() => readerOf(ABOVE_SAFE_VARUINT).varuint()).toThrow(`a 8-byte ${LABEL} holds a varuint above the largest safe integer`);
        expect(() => readerOf([1, 0xff]).string()).toThrow(`a 2-byte ${LABEL} holds invalid UTF-8`);
        const trailing = readerOf([1, 2]);
        trailing.u8();
        expect(() => trailing.finish()).toThrow(`a 2-byte ${LABEL} has 1 trailing bytes`);
    });
});
