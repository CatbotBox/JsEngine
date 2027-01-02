export interface AudioLoop {
    readonly startSeconds: number;
    readonly endSeconds: number;
}

const ID3_MARK = "ID3";
const ID3_HEADER_BYTES = 10;
const ID3_VERSION_OFFSET = 3;
const ID3_SIZE_OFFSET = 6;
const ID3_VERSION_WITH_SAFE_FRAME_SIZES = 4;
const FRAME_HEADER_BYTES = 10;
const FRAME_NAME_BYTES = 4;
const SIZE_BYTES = 4;
const USER_TEXT_FRAME = "TXXX";
const SAFE_BITS_PER_BYTE = 7;
const BITS_PER_BYTE = 8;
const TEXT_ENCODINGS = ["latin1", "utf-16", "utf-16be", "utf-8"] as const;
const BYTE_ORDER_MARK = /﻿/g;
const TEXT_SEPARATOR = "\0";
const LOOP_START_TAG = "LOOPSTART";
const LOOP_LENGTH_TAG = "LOOPLENGTH";
const WHOLE_NUMBER = /^\d+$/;

const SYNC_BYTE = 0xff;
const SYNC_MASK = 0xe0;
const VERSION_SHIFT = 3;
const VERSION_MASK = 3;
const RATE_SHIFT = 2;
const RATE_MASK = 3;
const MPEG_1_RATES_HZ: readonly number[] = [44100, 48000, 32000];
const RATE_DIVISOR_BY_VERSION: readonly (number | undefined)[] = [4, undefined, 2, 1];

function textAt(bytes: Uint8Array, offset: number, length: number): string {
    return String.fromCharCode(...bytes.subarray(offset, offset + length));
}

function sizeAt(bytes: Uint8Array, offset: number, bitsPerByte: number): number {
    return bytes.subarray(offset, offset + SIZE_BYTES).reduce((size, byte) => size * (1 << bitsPerByte) + byte, 0);
}

function userText(frame: Uint8Array): readonly string[] {
    const encoding = TEXT_ENCODINGS[frame[0]];
    return encoding === undefined ? [] : new TextDecoder(encoding).decode(frame.subarray(1)).replace(BYTE_ORDER_MARK, "").split(TEXT_SEPARATOR);
}

function userTextsIn(bytes: Uint8Array, tagEnd: number): ReadonlyMap<string, string> {
    const texts = new Map<string, string>();
    const sizeBits = bytes[ID3_VERSION_OFFSET] >= ID3_VERSION_WITH_SAFE_FRAME_SIZES ? SAFE_BITS_PER_BYTE : BITS_PER_BYTE;
    for (let offset = ID3_HEADER_BYTES; offset + FRAME_HEADER_BYTES <= tagEnd && bytes[offset] !== 0;) {
        const start = offset + FRAME_HEADER_BYTES, end = start + sizeAt(bytes, offset + FRAME_NAME_BYTES, sizeBits);
        if (textAt(bytes, offset, FRAME_NAME_BYTES) === USER_TEXT_FRAME && end <= tagEnd) {
            const [name, text] = userText(bytes.subarray(start, end));
            if (text !== undefined) texts.set(name.toUpperCase(), text);
        }
        offset = end;
    }
    return texts;
}

function sampleRateFrom(bytes: Uint8Array, offset: number): number | undefined {
    if (bytes[offset] !== SYNC_BYTE || (bytes[offset + 1] & SYNC_MASK) !== SYNC_MASK) return undefined;
    const divisor = RATE_DIVISOR_BY_VERSION[bytes[offset + 1] >> VERSION_SHIFT & VERSION_MASK], rate = MPEG_1_RATES_HZ[bytes[offset + 2] >> RATE_SHIFT & RATE_MASK];
    return divisor === undefined || rate === undefined ? undefined : rate / divisor;
}

function samplesOf(text: string | undefined): number | undefined {
    return text !== undefined && WHOLE_NUMBER.test(text) ? Number(text) : undefined;
}

export function mp3LoopOf(bytes: Uint8Array): AudioLoop | undefined {
    if (bytes.length < ID3_HEADER_BYTES || textAt(bytes, 0, ID3_MARK.length) !== ID3_MARK) return undefined;
    const tagEnd = ID3_HEADER_BYTES + sizeAt(bytes, ID3_SIZE_OFFSET, SAFE_BITS_PER_BYTE);
    const texts = userTextsIn(bytes, Math.min(tagEnd, bytes.length)), rate = sampleRateFrom(bytes, tagEnd);
    const start = samplesOf(texts.get(LOOP_START_TAG)), length = samplesOf(texts.get(LOOP_LENGTH_TAG));
    if (start === undefined || length === undefined || length === 0 || rate === undefined) return undefined;
    return {startSeconds: start / rate, endSeconds: (start + length) / rate};
}
