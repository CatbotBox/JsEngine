import {
    AC_ZERO_RUN_COEFFICIENTS,
    AC_ZERO_RUN_SYMBOL_RUN,
    BASELINE_SAMPLE_BITS,
    BITS_PER_BYTE,
    BLOCK_AREA,
    BLOCK_SIZE,
    BYTE_MAX,
    HUFFMAN_MAX_CODE_LENGTH,
    LAST_COEFFICIENT,
    LENGTH_FIELD_BYTES,
    MARKER_DHT,
    MARKER_DQT,
    MARKER_DRI,
    MARKER_EOI,
    MARKER_PREFIX,
    MARKER_RST0,
    MARKER_SOF0,
    MARKER_SOI,
    MARKER_SOS,
    RGBA_BYTES,
    SAMPLE_CENTER,
    YCC_CHANNELS,
    ZIGZAG_TO_NATURAL,
} from "./jpegFormat";

const MARKER_APP0 = 0xE0;

const FDCT_OUTPUT_SCALE = 0.25;
const DCT_ANGLE_DIVISOR = 16;

const HUFFMAN_CLASS_AC_BITS = 0x10;
const HUFFMAN_SYMBOL_COUNT = 256;
const AC_ZERO_RUN_SYMBOL = 0xF0;
const AC_END_OF_BLOCK_SYMBOL = 0x00;
const RESTART_MARKER_INDEX_MASK = 7;

const SPECTRAL_SELECTION_START = 0;
const SUCCESSIVE_APPROXIMATION = 0;

const LUMA_FROM_R = 0.299;
const LUMA_FROM_G = 0.587;
const LUMA_FROM_B = 0.114;
const CB_FROM_R = 0.168736;
const CB_FROM_G = 0.331264;
const CB_FROM_B = 0.5;
const CR_FROM_R = 0.5;
const CR_FROM_G = 0.418688;
const CR_FROM_B = 0.081312;

const DEFAULT_QUALITY = 90;
const MIN_QUALITY = 1;
const MAX_QUALITY = 100;
const IJG_QUALITY_MIDPOINT = 50;
const IJG_LOW_QUALITY_NUMERATOR = 5000;
const IJG_HIGH_QUALITY_BASE = 200;
const PERCENT = 100;
const PERCENT_ROUNDING = 50;
const MIN_QUANT_VALUE = 1;
const CHROMA_SUBSAMPLING_420_FACTOR = 2;
const JFIF_LUMA_ID = 1;
const JFIF_CB_ID = 2;
const JFIF_CR_ID = 3;
const JFIF_APP0_PAYLOAD = [0x4A, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0];

export interface JpegEncodeOptions {
    quality?: number;
    chromaSubsampling?: "4:4:4" | "4:2:0";
    restartInterval?: number;
    greyscale?: boolean;
}

export function encodeJpeg(width: number, height: number, rgba: Uint8Array, options: JpegEncodeOptions = {}): Uint8Array {
    return new JpegEncoder(width, height, rgba, options).encode();
}

interface EncoderComponent {
    readonly id: number;
    readonly sampling: number;
    readonly tableId: number;
    readonly plane: Float32Array;
    readonly planeWidth: number;
    dcPredictor: number;
}

class JpegEncoder {
    private readonly restartInterval: number;
    private readonly components: EncoderComponent[];
    private readonly mcusPerLine: number;
    private readonly mcusPerColumn: number;
    private readonly quantTables: Int32Array[];
    private readonly dcCodes: HuffmanCodes[];
    private readonly acCodes: HuffmanCodes[];
    private readonly writer = new BitWriter();
    private readonly block = new Float32Array(BLOCK_AREA);
    private readonly quantized = new Int32Array(BLOCK_AREA);

    public constructor(private readonly width: number, private readonly height: number, rgba: Uint8Array, options: JpegEncodeOptions) {
        const quality = options.quality ?? DEFAULT_QUALITY;
        this.restartInterval = options.restartInterval ?? 0;
        const lumaSampling = options.chromaSubsampling === "4:2:0" && !options.greyscale ? CHROMA_SUBSAMPLING_420_FACTOR : 1;
        this.mcusPerLine = Math.ceil(width / (BLOCK_SIZE * lumaSampling));
        this.mcusPerColumn = Math.ceil(height / (BLOCK_SIZE * lumaSampling));
        const ycc = toYCbCr(width, height, rgba);
        const descriptors = [{id: JFIF_LUMA_ID, sampling: lumaSampling, tableId: 0, channel: 0}];
        if (!options.greyscale) descriptors.push({id: JFIF_CB_ID, sampling: 1, tableId: 1, channel: 1}, {id: JFIF_CR_ID, sampling: 1, tableId: 1, channel: 2});
        this.components = descriptors.map(descriptor => {
            const planeWidth = this.mcusPerLine * descriptor.sampling * BLOCK_SIZE;
            const planeHeight = this.mcusPerColumn * descriptor.sampling * BLOCK_SIZE;
            return {
                id: descriptor.id,
                sampling: descriptor.sampling,
                tableId: descriptor.tableId,
                planeWidth,
                plane: buildComponentPlane(ycc, width, height, descriptor.channel, planeWidth, planeHeight, lumaSampling / descriptor.sampling),
                dcPredictor: 0,
            };
        });
        this.quantTables = [scaleQuantTable(STANDARD_LUMINANCE_QUANT, quality), scaleQuantTable(STANDARD_CHROMINANCE_QUANT, quality)];
        this.dcCodes = [buildHuffmanCodes(STANDARD_DC_LUMINANCE), buildHuffmanCodes(STANDARD_DC_CHROMINANCE)];
        this.acCodes = [buildHuffmanCodes(STANDARD_AC_LUMINANCE), buildHuffmanCodes(STANDARD_AC_CHROMINANCE)];
    }

    public encode(): Uint8Array {
        const writer = this.writer;
        const tableCount = this.components.length === 1 ? 1 : 2;
        writer.writeMarker(MARKER_SOI);
        writer.writeSegment(MARKER_APP0, JFIF_APP0_PAYLOAD);
        for (let id = 0; id < tableCount; id++) {
            const table = this.quantTables[id];
            const zigzag: number[] = [id];
            for (let k = 0; k < BLOCK_AREA; k++) zigzag.push(table[ZIGZAG_TO_NATURAL[k]]);
            writer.writeSegment(MARKER_DQT, zigzag);
        }
        const frameHeader = [BASELINE_SAMPLE_BITS, this.height >> 8, this.height & 255, this.width >> 8, this.width & 255, this.components.length];
        for (const component of this.components) frameHeader.push(component.id, (component.sampling << 4) | component.sampling, component.tableId);
        writer.writeSegment(MARKER_SOF0, frameHeader);
        for (let id = 0; id < tableCount; id++) {
            const dc = id === 0 ? STANDARD_DC_LUMINANCE : STANDARD_DC_CHROMINANCE;
            const ac = id === 0 ? STANDARD_AC_LUMINANCE : STANDARD_AC_CHROMINANCE;
            writer.writeSegment(MARKER_DHT, [id, ...dc.counts, ...dc.values]);
            writer.writeSegment(MARKER_DHT, [HUFFMAN_CLASS_AC_BITS | id, ...ac.counts, ...ac.values]);
        }
        if (this.restartInterval > 0) writer.writeSegment(MARKER_DRI, [this.restartInterval >> 8, this.restartInterval & 255]);
        const scanHeader = [this.components.length];
        for (const component of this.components) scanHeader.push(component.id, (component.tableId << 4) | component.tableId);
        scanHeader.push(SPECTRAL_SELECTION_START, LAST_COEFFICIENT, SUCCESSIVE_APPROXIMATION);
        writer.writeSegment(MARKER_SOS, scanHeader);
        this.encodeScan();
        writer.writeMarker(MARKER_EOI);
        return writer.toBytes();
    }

    private encodeScan(): void {
        let mcuIndex = 0;
        let restartCount = 0;
        for (let mcuY = 0; mcuY < this.mcusPerColumn; mcuY++) {
            for (let mcuX = 0; mcuX < this.mcusPerLine; mcuX++) {
                if (this.restartInterval > 0 && mcuIndex > 0 && mcuIndex % this.restartInterval === 0) {
                    this.writer.flushBits();
                    this.writer.writeMarker(MARKER_RST0 + (restartCount++ & RESTART_MARKER_INDEX_MASK));
                    for (const component of this.components) component.dcPredictor = 0;
                }
                for (const component of this.components) {
                    for (let v = 0; v < component.sampling; v++) {
                        for (let h = 0; h < component.sampling; h++) {
                            this.encodeBlock(component, mcuX * component.sampling + h, mcuY * component.sampling + v);
                        }
                    }
                }
                mcuIndex++;
            }
        }
        this.writer.flushBits();
    }

    private encodeBlock(component: EncoderComponent, blockX: number, blockY: number): void {
        const block = this.block;
        const quantized = this.quantized;
        const planeOffset = blockY * BLOCK_SIZE * component.planeWidth + blockX * BLOCK_SIZE;
        for (let row = 0; row < BLOCK_SIZE; row++) {
            for (let column = 0; column < BLOCK_SIZE; column++) {
                block[row * BLOCK_SIZE + column] = component.plane[planeOffset + row * component.planeWidth + column] - SAMPLE_CENTER;
            }
        }
        forwardDctBlock(block);
        const quantTable = this.quantTables[component.tableId];
        for (let k = 0; k < BLOCK_AREA; k++) {
            const natural = ZIGZAG_TO_NATURAL[k];
            quantized[k] = Math.round(block[natural] / quantTable[natural]);
        }
        const dcCodes = this.dcCodes[component.tableId];
        const acCodes = this.acCodes[component.tableId];
        const diff = quantized[0] - component.dcPredictor;
        component.dcPredictor = quantized[0];
        this.writeCoefficient(dcCodes, 0, diff);
        let run = 0;
        for (let k = 1; k < BLOCK_AREA; k++) {
            const value = quantized[k];
            if (value === 0) {
                run++;
                continue;
            }
            while (run > AC_ZERO_RUN_SYMBOL_RUN) {
                this.writer.writeCode(acCodes, AC_ZERO_RUN_SYMBOL);
                run -= AC_ZERO_RUN_COEFFICIENTS;
            }
            this.writeCoefficient(acCodes, run, value);
            run = 0;
        }
        if (run > 0) this.writer.writeCode(acCodes, AC_END_OF_BLOCK_SYMBOL);
    }

    private writeCoefficient(codes: HuffmanCodes, run: number, value: number): void {
        const size = bitSizeOf(value);
        this.writer.writeCode(codes, (run << 4) | size);
        if (size > 0) this.writer.writeBits(value < 0 ? value + (1 << size) - 1 : value, size);
    }
}

interface HuffmanCodes {
    readonly code: Uint16Array;
    readonly length: Uint8Array;
}

interface StandardHuffmanTable {
    readonly counts: readonly number[];
    readonly values: readonly number[];
}

function buildHuffmanCodes(table: StandardHuffmanTable): HuffmanCodes {
    const code = new Uint16Array(HUFFMAN_SYMBOL_COUNT);
    const length = new Uint8Array(HUFFMAN_SYMBOL_COUNT);
    let current = 0, k = 0;
    for (let bits = 1; bits <= HUFFMAN_MAX_CODE_LENGTH; bits++) {
        for (let i = 0; i < table.counts[bits - 1]; i++, k++, current++) {
            code[table.values[k]] = current;
            length[table.values[k]] = bits;
        }
        current <<= 1;
    }
    if (k !== table.values.length) throw new Error("Standard Huffman table counts do not match its values");
    return {code, length};
}

class BitWriter {
    private readonly bytes: number[] = [];
    private bitBuffer = 0;
    private bitCount = 0;

    public writeMarker(marker: number): void {
        this.bytes.push(MARKER_PREFIX, marker);
    }

    public writeSegment(marker: number, payload: number[]): void {
        const length = payload.length + LENGTH_FIELD_BYTES;
        this.bytes.push(MARKER_PREFIX, marker, length >> 8, length & 255, ...payload);
    }

    public writeCode(codes: HuffmanCodes, symbol: number): void {
        const length = codes.length[symbol];
        if (length === 0) throw new Error(`Huffman table has no code for symbol 0x${symbol.toString(16)}`);
        this.writeBits(codes.code[symbol], length);
    }

    public writeBits(value: number, count: number): void {
        for (let bit = count - 1; bit >= 0; bit--) {
            this.bitBuffer = (this.bitBuffer << 1) | ((value >> bit) & 1);
            if (++this.bitCount === BITS_PER_BYTE) this.emitByte();
        }
    }

    public flushBits(): void {
        while (this.bitCount !== 0) this.writeBits(1, 1);
    }

    public toBytes(): Uint8Array {
        return new Uint8Array(this.bytes);
    }

    private emitByte(): void {
        this.bytes.push(this.bitBuffer);
        if (this.bitBuffer === MARKER_PREFIX) this.bytes.push(0);
        this.bitBuffer = 0;
        this.bitCount = 0;
    }
}

function toYCbCr(width: number, height: number, rgba: Uint8Array): Float32Array {
    const ycc = new Float32Array(width * height * YCC_CHANNELS);
    for (let i = 0, input = 0, output = 0; i < width * height; i++, input += RGBA_BYTES, output += YCC_CHANNELS) {
        const r = rgba[input], g = rgba[input + 1], b = rgba[input + 2];
        ycc[output] = LUMA_FROM_R * r + LUMA_FROM_G * g + LUMA_FROM_B * b;
        ycc[output + 1] = SAMPLE_CENTER - CB_FROM_R * r - CB_FROM_G * g + CB_FROM_B * b;
        ycc[output + 2] = SAMPLE_CENTER + CR_FROM_R * r - CR_FROM_G * g - CR_FROM_B * b;
    }
    return ycc;
}

function buildComponentPlane(ycc: Float32Array, width: number, height: number, channel: number, planeWidth: number, planeHeight: number, reduction: number): Float32Array {
    const plane = new Float32Array(planeWidth * planeHeight);
    const sampleCount = reduction * reduction;
    for (let y = 0; y < planeHeight; y++) {
        for (let x = 0; x < planeWidth; x++) {
            let sum = 0;
            for (let dy = 0; dy < reduction; dy++) {
                const sourceY = Math.min(height - 1, y * reduction + dy);
                for (let dx = 0; dx < reduction; dx++) {
                    const sourceX = Math.min(width - 1, x * reduction + dx);
                    sum += ycc[(sourceY * width + sourceX) * YCC_CHANNELS + channel];
                }
            }
            plane[y * planeWidth + x] = sum / sampleCount;
        }
    }
    return plane;
}

const dctCosine = (() => {
    const table = new Float32Array(BLOCK_AREA);
    for (let x = 0; x < BLOCK_SIZE; x++) {
        for (let u = 0; u < BLOCK_SIZE; u++) {
            table[x * BLOCK_SIZE + u] = Math.cos((2 * x + 1) * u * Math.PI / DCT_ANGLE_DIVISOR) * (u === 0 ? Math.SQRT1_2 : 1);
        }
    }
    return table;
})();

const fdctWorkspace = new Float32Array(BLOCK_AREA);

function forwardDctBlock(block: Float32Array): void {
    const workspace = fdctWorkspace;
    for (let y = 0; y < BLOCK_SIZE; y++) {
        for (let u = 0; u < BLOCK_SIZE; u++) {
            let sum = 0;
            for (let x = 0; x < BLOCK_SIZE; x++) sum += block[y * BLOCK_SIZE + x] * dctCosine[x * BLOCK_SIZE + u];
            workspace[y * BLOCK_SIZE + u] = sum;
        }
    }
    for (let v = 0; v < BLOCK_SIZE; v++) {
        for (let u = 0; u < BLOCK_SIZE; u++) {
            let sum = 0;
            for (let y = 0; y < BLOCK_SIZE; y++) sum += workspace[y * BLOCK_SIZE + u] * dctCosine[y * BLOCK_SIZE + v];
            block[v * BLOCK_SIZE + u] = sum * FDCT_OUTPUT_SCALE;
        }
    }
}

function scaleQuantTable(standard: readonly number[], quality: number): Int32Array {
    const clampedQuality = Math.max(MIN_QUALITY, Math.min(MAX_QUALITY, quality));
    const scale = clampedQuality < IJG_QUALITY_MIDPOINT ? IJG_LOW_QUALITY_NUMERATOR / clampedQuality : IJG_HIGH_QUALITY_BASE - clampedQuality * 2;
    const table = new Int32Array(BLOCK_AREA);
    for (let i = 0; i < BLOCK_AREA; i++) table[i] = Math.max(MIN_QUANT_VALUE, Math.min(BYTE_MAX, Math.floor((standard[i] * scale + PERCENT_ROUNDING) / PERCENT)));
    return table;
}

function bitSizeOf(value: number): number {
    let magnitude = Math.abs(value);
    let size = 0;
    while (magnitude !== 0) {
        size++;
        magnitude >>= 1;
    }
    return size;
}

const STANDARD_LUMINANCE_QUANT = [
    16, 11, 10, 16, 24, 40, 51, 61,
    12, 12, 14, 19, 26, 58, 60, 55,
    14, 13, 16, 24, 40, 57, 69, 56,
    14, 17, 22, 29, 51, 87, 80, 62,
    18, 22, 37, 56, 68, 109, 103, 77,
    24, 35, 55, 64, 81, 104, 113, 92,
    49, 64, 78, 87, 103, 121, 120, 101,
    72, 92, 95, 98, 112, 100, 103, 99,
];

const STANDARD_CHROMINANCE_QUANT = [
    17, 18, 24, 47, 99, 99, 99, 99,
    18, 21, 26, 66, 99, 99, 99, 99,
    24, 26, 56, 99, 99, 99, 99, 99,
    47, 66, 99, 99, 99, 99, 99, 99,
    99, 99, 99, 99, 99, 99, 99, 99,
    99, 99, 99, 99, 99, 99, 99, 99,
    99, 99, 99, 99, 99, 99, 99, 99,
    99, 99, 99, 99, 99, 99, 99, 99,
];

const STANDARD_DC_LUMINANCE: StandardHuffmanTable = {
    counts: [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0],
    values: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};

const STANDARD_DC_CHROMINANCE: StandardHuffmanTable = {
    counts: [0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0],
    values: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};

const STANDARD_AC_LUMINANCE: StandardHuffmanTable = {
    counts: [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 0x7D],
    values: [
        0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07,
        0x22, 0x71, 0x14, 0x32, 0x81, 0x91, 0xA1, 0x08, 0x23, 0x42, 0xB1, 0xC1, 0x15, 0x52, 0xD1, 0xF0,
        0x24, 0x33, 0x62, 0x72, 0x82, 0x09, 0x0A, 0x16, 0x17, 0x18, 0x19, 0x1A, 0x25, 0x26, 0x27, 0x28,
        0x29, 0x2A, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3A, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49,
        0x4A, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5A, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69,
        0x6A, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7A, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89,
        0x8A, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9A, 0xA2, 0xA3, 0xA4, 0xA5, 0xA6, 0xA7,
        0xA8, 0xA9, 0xAA, 0xB2, 0xB3, 0xB4, 0xB5, 0xB6, 0xB7, 0xB8, 0xB9, 0xBA, 0xC2, 0xC3, 0xC4, 0xC5,
        0xC6, 0xC7, 0xC8, 0xC9, 0xCA, 0xD2, 0xD3, 0xD4, 0xD5, 0xD6, 0xD7, 0xD8, 0xD9, 0xDA, 0xE1, 0xE2,
        0xE3, 0xE4, 0xE5, 0xE6, 0xE7, 0xE8, 0xE9, 0xEA, 0xF1, 0xF2, 0xF3, 0xF4, 0xF5, 0xF6, 0xF7, 0xF8,
        0xF9, 0xFA,
    ],
};

const STANDARD_AC_CHROMINANCE: StandardHuffmanTable = {
    counts: [0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 0x77],
    values: [
        0x00, 0x01, 0x02, 0x03, 0x11, 0x04, 0x05, 0x21, 0x31, 0x06, 0x12, 0x41, 0x51, 0x07, 0x61, 0x71,
        0x13, 0x22, 0x32, 0x81, 0x08, 0x14, 0x42, 0x91, 0xA1, 0xB1, 0xC1, 0x09, 0x23, 0x33, 0x52, 0xF0,
        0x15, 0x62, 0x72, 0xD1, 0x0A, 0x16, 0x24, 0x34, 0xE1, 0x25, 0xF1, 0x17, 0x18, 0x19, 0x1A, 0x26,
        0x27, 0x28, 0x29, 0x2A, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3A, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48,
        0x49, 0x4A, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5A, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68,
        0x69, 0x6A, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7A, 0x82, 0x83, 0x84, 0x85, 0x86, 0x87,
        0x88, 0x89, 0x8A, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9A, 0xA2, 0xA3, 0xA4, 0xA5,
        0xA6, 0xA7, 0xA8, 0xA9, 0xAA, 0xB2, 0xB3, 0xB4, 0xB5, 0xB6, 0xB7, 0xB8, 0xB9, 0xBA, 0xC2, 0xC3,
        0xC4, 0xC5, 0xC6, 0xC7, 0xC8, 0xC9, 0xCA, 0xD2, 0xD3, 0xD4, 0xD5, 0xD6, 0xD7, 0xD8, 0xD9, 0xDA,
        0xE2, 0xE3, 0xE4, 0xE5, 0xE6, 0xE7, 0xE8, 0xE9, 0xEA, 0xF2, 0xF3, 0xF4, 0xF5, 0xF6, 0xF7, 0xF8,
        0xF9, 0xFA,
    ],
};
