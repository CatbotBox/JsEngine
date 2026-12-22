export const MARKER_PREFIX = 0xFF;
export const MARKER_SOF0 = 0xC0;
export const MARKER_DHT = 0xC4;
export const MARKER_RST0 = 0xD0;
export const MARKER_SOI = 0xD8;
export const MARKER_EOI = 0xD9;
export const MARKER_SOS = 0xDA;
export const MARKER_DQT = 0xDB;
export const MARKER_DRI = 0xDD;

export const LENGTH_FIELD_BYTES = 2;
export const BITS_PER_BYTE = 8;
export const BYTE_MAX = 255;
export const RGBA_BYTES = 4;
export const YCC_CHANNELS = 3;

export const BLOCK_SIZE = 8;
export const BLOCK_AREA = 64;
export const LAST_COEFFICIENT = 63;
export const SAMPLE_CENTER = 128;

export const HUFFMAN_MAX_CODE_LENGTH = 16;
export const AC_ZERO_RUN_SYMBOL_RUN = 15;
export const AC_ZERO_RUN_COEFFICIENTS = 16;

export const BASELINE_SAMPLE_BITS = 8;

export const ZIGZAG_TO_NATURAL = new Uint8Array([
    0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28,
    35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63,
]);
