import {describe, expect, test} from "../../engine/testing/harness";
import {sha256} from "./sha256";

const HEX_RADIX = 16;
const HEX_DIGITS_PER_BYTE = 2;
const ONE_BLOCK_BYTES = 64;
const PADDING_EDGE_BYTES = 55;
const SPANNING_BYTES = 1000;
const LONG_TEXT_REPEATS = 20;
const ONE_BYTE = 1;
const BYTE_PATTERN_STEP = 31;
const BYTE_PATTERN_OFFSET = 7;
const BYTE_MASK = 0xff;

function hexOf(bytes: Uint8Array): string {
    return [...bytes].map(byte => byte.toString(HEX_RADIX).padStart(HEX_DIGITS_PER_BYTE, "0")).join("");
}

async function subtleHexOf(bytes: Uint8Array): Promise<string> {
    return hexOf(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes.slice())));
}

function bytesOf(length: number): Uint8Array {
    return Uint8Array.from({length}, (_, index) => (index * BYTE_PATTERN_STEP + BYTE_PATTERN_OFFSET) & BYTE_MASK);
}

describe("sha256 without crypto.subtle", () => {
    test("matches the standard test vectors", () => {
        expect(hexOf(sha256(new Uint8Array()))).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
        expect(hexOf(sha256(new TextEncoder().encode("abc")))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    });

    test("matches crypto.subtle at block and padding edges and across blocks", async () => {
        for (const length of [ONE_BYTE, PADDING_EDGE_BYTES, PADDING_EDGE_BYTES + ONE_BYTE, ONE_BLOCK_BYTES - ONE_BYTE, ONE_BLOCK_BYTES, ONE_BLOCK_BYTES + ONE_BYTE, SPANNING_BYTES]) {
            const bytes = bytesOf(length);
            expect([length, hexOf(sha256(bytes))]).toEqual([length, await subtleHexOf(bytes)]);
        }
        const text = new TextEncoder().encode("{\"entities\": [\"é\", \"☃\"]}\n".repeat(LONG_TEXT_REPEATS));
        expect(hexOf(sha256(text))).toBe(await subtleHexOf(text));
    });
});
