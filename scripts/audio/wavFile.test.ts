import {describe, expect, test} from "../../src/engine/testing/harness";
import {encodeStereoWav16, encodeWav16, PCM16_BYTES_PER_SAMPLE, WAV_HEADER_BYTES} from "./wavFile";

const SAMPLE_RATE_HZ = 22050;
const LITTLE_ENDIAN = true;
const ASCII = "latin1";

function asciiAt(bytes: Uint8Array, offset: number, length: number): string {
    return Buffer.from(bytes.subarray(offset, offset + length)).toString(ASCII);
}

describe("encodeWav16", () => {
    test("writes a mono 16-bit PCM RIFF header and clamped little-endian samples", () => {
        const bytes = encodeWav16(SAMPLE_RATE_HZ, Float32Array.from([0, 1, -1, 2, -0.5]));
        const view = new DataView(bytes.buffer);
        expect(bytes.length).toBe(WAV_HEADER_BYTES + 5 * PCM16_BYTES_PER_SAMPLE);
        expect([asciiAt(bytes, 0, 4), asciiAt(bytes, 8, 4), asciiAt(bytes, 12, 4), asciiAt(bytes, 36, 4)]).toEqual(["RIFF", "WAVE", "fmt ", "data"]);
        expect(view.getUint32(4, LITTLE_ENDIAN)).toBe(bytes.length - 8);
        expect([view.getUint16(20, LITTLE_ENDIAN), view.getUint16(22, LITTLE_ENDIAN), view.getUint32(24, LITTLE_ENDIAN)]).toEqual([1, 1, SAMPLE_RATE_HZ]);
        expect([view.getUint32(28, LITTLE_ENDIAN), view.getUint16(32, LITTLE_ENDIAN), view.getUint16(34, LITTLE_ENDIAN)]).toEqual([SAMPLE_RATE_HZ * 2, 2, 16]);
        expect(view.getUint32(40, LITTLE_ENDIAN)).toBe(5 * PCM16_BYTES_PER_SAMPLE);
        const samples = [0, 1, 2, 3, 4].map(i => view.getInt16(WAV_HEADER_BYTES + i * PCM16_BYTES_PER_SAMPLE, LITTLE_ENDIAN));
        expect(samples).toEqual([0, 32767, -32768, 32767, -16384]);
    });
});

describe("encodeStereoWav16", () => {
    test("interleaves left and right samples behind a two-channel header", () => {
        const bytes = encodeStereoWav16(SAMPLE_RATE_HZ, Float32Array.from([0, 1]), Float32Array.from([-1, -0.5]));
        const view = new DataView(bytes.buffer);
        expect([view.getUint16(22, LITTLE_ENDIAN), view.getUint32(28, LITTLE_ENDIAN), view.getUint16(32, LITTLE_ENDIAN), view.getUint32(40, LITTLE_ENDIAN)]).toEqual([2, SAMPLE_RATE_HZ * 4, 4, 8]);
        expect([0, 1, 2, 3].map(i => view.getInt16(WAV_HEADER_BYTES + i * PCM16_BYTES_PER_SAMPLE, LITTLE_ENDIAN))).toEqual([0, -32768, 32767, -16384]);
    });
});
