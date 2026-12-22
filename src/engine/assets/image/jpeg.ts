import type {DecodedImage, ImageDecoderEntry} from "./decodedImage";

const MARKER_PREFIX = 0xFF;
const MARKER_SOF0 = 0xC0;
const MARKER_DHT = 0xC4;
const MARKER_RST0 = 0xD0;
const MARKER_SOI = 0xD8;
const MARKER_EOI = 0xD9;
const MARKER_SOS = 0xDA;
const MARKER_DQT = 0xDB;
const MARKER_DRI = 0xDD;

const LENGTH_FIELD_BYTES = 2;
const BITS_PER_BYTE = 8;
const BYTE_MAX = 255;
const RGBA_BYTES = 4;
const YCC_CHANNELS = 3;

const BLOCK_SIZE = 8;
const BLOCK_AREA = 64;
const LAST_COEFFICIENT = 63;
const SAMPLE_CENTER = 128;

const HUFFMAN_MAX_CODE_LENGTH = 16;
const AC_ZERO_RUN_SYMBOL_RUN = 15;
const AC_ZERO_RUN_COEFFICIENTS = 16;

const BASELINE_SAMPLE_BITS = 8;

const ZIGZAG_TO_NATURAL = new Uint8Array([
    0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28,
    35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63,
]);

const MARKER_SOF1 = 0xC1;
const MARKER_SOF2 = 0xC2;
const MARKER_JPG = 0xC8;
const MARKER_DAC = 0xCC;
const MARKER_SOF15 = 0xCF;
const MARKER_RST7 = 0xD7;
const MARKER_APP14 = 0xEE;

const MARKER_BYTES = 2;
const STUFFED_FF_BYTES = 2;
const OPAQUE_ALPHA = 255;

const SAMPLE_CENTER_PLUS_ROUNDING = 128.5;
const IDCT_OUTPUT_SCALE = 0.125;

const QUANT_PRECISION_8_BIT = 0;
const QUANT_16_BIT_ENTRY_BYTES = 2;
const HUFFMAN_CLASS_DC = 0;
const HUFFMAN_SEGMENT_HEADER_BYTES = 17;
const HUFFMAN_LOOKAHEAD_BITS = 8;
const HUFFMAN_LOOKAHEAD_ENTRIES = 256;
const INT32_MAX = 0x7FFFFFFF;
const BIT_BUFFER_REFILL_LIMIT_BITS = 24;

const FRAME_HEIGHT_OFFSET = 1;
const FRAME_WIDTH_OFFSET = 3;
const FRAME_COMPONENT_COUNT_OFFSET = 5;
const FRAME_COMPONENTS_OFFSET = 6;
const FRAME_COMPONENT_BYTES = 3;
const MAX_SAMPLING_FACTOR = 4;
const SCAN_COMPONENTS_OFFSET = 1;
const SCAN_COMPONENT_BYTES = 2;

const ADOBE_SIGNATURE = [0x41, 0x64, 0x6F, 0x62, 0x65];
const ADOBE_TRANSFORM_OFFSET = 11;
const ADOBE_SEGMENT_MIN_BYTES = 12;
const ADOBE_TRANSFORM_NONE = 0;
const COMPONENT_ID_R = 82;
const COMPONENT_ID_G = 71;
const COMPONENT_ID_B = 66;

const YCC_FIXED_POINT_BITS = 16;
const YCC_FIXED_POINT_HALF = 32768;
const YCC_CR_TO_R_FIXED = 91881;
const YCC_CB_TO_G_FIXED = 22554;
const YCC_CR_TO_G_FIXED = 46802;
const YCC_CB_TO_B_FIXED = 116130;

const AAN_SQRT2 = 1.414213562;
const AAN_2_COS_PI_8 = 1.847759065;
const AAN_2_COS_PI_8_MINUS_COS_3PI_8 = 1.082392200;
const AAN_2_COS_PI_8_PLUS_COS_3PI_8 = 2.613125930;

const CONVERT_TO_PNG = "re-save it as a baseline JPEG or convert it to PNG";

export function decodeJpeg(bytes: Uint8Array): DecodedImage {
    return new JpegDecoder(bytes).decode();
}

export const JPEG_IMAGE_DECODER: ImageDecoderEntry = {extensions: [".jpg", ".jpeg"], decode: decodeJpeg};

interface FrameComponent {
    readonly id: number;
    readonly horizontalSampling: number;
    readonly verticalSampling: number;
    readonly quantTableId: number;
    readonly planeWidth: number;
    readonly plane: Uint8Array;
    dequantScale: Float32Array;
    dcTable: HuffmanTable;
    acTable: HuffmanTable;
    dcPredictor: number;
}

interface Frame {
    readonly width: number;
    readonly height: number;
    readonly components: FrameComponent[];
    readonly maxHorizontalSampling: number;
    readonly maxVerticalSampling: number;
    readonly mcusPerLine: number;
    readonly mcusPerColumn: number;
}

class JpegDecoder {
    private readonly quantTables: (Int32Array | undefined)[] = [];
    private readonly dcTables: (HuffmanTable | undefined)[] = [];
    private readonly acTables: (HuffmanTable | undefined)[] = [];
    private restartInterval = 0;
    private adobeTransform: number | undefined;
    private frame: Frame | undefined;
    private readonly coefficients = new Float32Array(BLOCK_AREA);

    public constructor(private readonly bytes: Uint8Array) {
    }

    public decode(): DecodedImage {
        const bytes = this.bytes;
        if (bytes[0] !== MARKER_PREFIX || bytes[1] !== MARKER_SOI) throw new Error("Not a JPEG file: missing SOI marker");
        let offset = MARKER_BYTES;
        while (offset + 1 < bytes.length) {
            if (bytes[offset] !== MARKER_PREFIX) throw new Error(`JPEG is malformed: expected a marker at byte ${offset}`);
            const marker = bytes[offset + 1];
            offset += MARKER_BYTES;
            if (marker === MARKER_PREFIX) {
                offset--;
                continue;
            }
            if (marker === MARKER_EOI) break;
            if (marker === MARKER_SOI || (marker >= MARKER_RST0 && marker <= MARKER_RST7)) continue;
            const length = readUint16(bytes, offset);
            const segment = bytes.subarray(offset + LENGTH_FIELD_BYTES, offset + length);
            offset += length;
            if (marker === MARKER_DQT) this.readQuantTables(segment);
            else if (marker === MARKER_DHT) this.readHuffmanTables(segment);
            else if (marker === MARKER_SOF0 || marker === MARKER_SOF1) this.readFrame(segment);
            else if (marker === MARKER_SOF2) throw new Error(`Progressive JPEGs are not supported; ${CONVERT_TO_PNG}`);
            else if (isUnsupportedFrameMarker(marker)) throw new Error(`JPEG frame type 0x${marker.toString(16)} (lossless, hierarchical or arithmetic) is not supported; ${CONVERT_TO_PNG}`);
            else if (marker === MARKER_DRI) this.restartInterval = readUint16(segment, 0);
            else if (marker === MARKER_APP14) this.readAdobeSegment(segment);
            else if (marker === MARKER_SOS) offset = this.decodeScan(segment, offset);
        }
        if (this.frame === undefined) throw new Error("JPEG has no frame header");
        return this.toRgba(this.frame);
    }

    private readQuantTables(segment: Uint8Array): void {
        let offset = 0;
        while (offset < segment.length) {
            const precision = segment[offset] >> 4;
            const tableId = segment[offset] & 15;
            const table = new Int32Array(BLOCK_AREA);
            offset++;
            for (let k = 0; k < BLOCK_AREA; k++) {
                table[k] = precision === QUANT_PRECISION_8_BIT ? segment[offset + k] : readUint16(segment, offset + k * QUANT_16_BIT_ENTRY_BYTES);
            }
            offset += precision === QUANT_PRECISION_8_BIT ? BLOCK_AREA : BLOCK_AREA * QUANT_16_BIT_ENTRY_BYTES;
            this.quantTables[tableId] = table;
        }
    }

    private readHuffmanTables(segment: Uint8Array): void {
        let offset = 0;
        while (offset < segment.length) {
            const tableClass = segment[offset] >> 4;
            const tableId = segment[offset] & 15;
            const counts = segment.subarray(offset + 1, offset + HUFFMAN_SEGMENT_HEADER_BYTES);
            let total = 0;
            for (let i = 0; i < HUFFMAN_MAX_CODE_LENGTH; i++) total += counts[i];
            const values = segment.subarray(offset + HUFFMAN_SEGMENT_HEADER_BYTES, offset + HUFFMAN_SEGMENT_HEADER_BYTES + total);
            (tableClass === HUFFMAN_CLASS_DC ? this.dcTables : this.acTables)[tableId] = new HuffmanTable(counts, values);
            offset += HUFFMAN_SEGMENT_HEADER_BYTES + total;
        }
    }

    private readFrame(segment: Uint8Array): void {
        const precision = segment[0];
        if (precision !== BASELINE_SAMPLE_BITS) throw new Error(`${precision}-bit JPEGs are not supported; ${CONVERT_TO_PNG}`);
        const height = readUint16(segment, FRAME_HEIGHT_OFFSET);
        const width = readUint16(segment, FRAME_WIDTH_OFFSET);
        const componentCount = segment[FRAME_COMPONENT_COUNT_OFFSET];
        if (height === 0) throw new Error("JPEGs with a deferred height (DNL) are not supported");
        if (width === 0 || componentCount === 0) throw new Error("JPEG frame header is malformed");
        let maxHorizontalSampling = 1, maxVerticalSampling = 1;
        const descriptors: { id: number, h: number, v: number, quantTableId: number }[] = [];
        for (let i = 0; i < componentCount; i++) {
            const base = FRAME_COMPONENTS_OFFSET + i * FRAME_COMPONENT_BYTES;
            const h = segment[base + 1] >> 4, v = segment[base + 1] & 15;
            if (h < 1 || h > MAX_SAMPLING_FACTOR || v < 1 || v > MAX_SAMPLING_FACTOR) throw new Error("JPEG sampling factors are out of range");
            descriptors.push({id: segment[base], h, v, quantTableId: segment[base + 2]});
            maxHorizontalSampling = Math.max(maxHorizontalSampling, h);
            maxVerticalSampling = Math.max(maxVerticalSampling, v);
        }
        const mcusPerLine = Math.ceil(width / (BLOCK_SIZE * maxHorizontalSampling));
        const mcusPerColumn = Math.ceil(height / (BLOCK_SIZE * maxVerticalSampling));
        const components = descriptors.map(descriptor => {
            const planeWidth = mcusPerLine * descriptor.h * BLOCK_SIZE;
            const planeHeight = mcusPerColumn * descriptor.v * BLOCK_SIZE;
            return {
                id: descriptor.id,
                horizontalSampling: descriptor.h,
                verticalSampling: descriptor.v,
                quantTableId: descriptor.quantTableId,
                planeWidth,
                plane: new Uint8Array(planeWidth * planeHeight),
                dequantScale: EMPTY_SCALE,
                dcTable: EMPTY_TABLE,
                acTable: EMPTY_TABLE,
                dcPredictor: 0,
            };
        });
        this.frame = {width, height, components, maxHorizontalSampling, maxVerticalSampling, mcusPerLine, mcusPerColumn};
    }

    private readAdobeSegment(segment: Uint8Array): void {
        const isAdobe = segment.length >= ADOBE_SEGMENT_MIN_BYTES && segment[0] === ADOBE_SIGNATURE[0] && segment[1] === ADOBE_SIGNATURE[1] && segment[2] === ADOBE_SIGNATURE[2] && segment[3] === ADOBE_SIGNATURE[3] && segment[4] === ADOBE_SIGNATURE[4];
        if (isAdobe) this.adobeTransform = segment[ADOBE_TRANSFORM_OFFSET];
    }

    private decodeScan(segment: Uint8Array, dataOffset: number): number {
        const frame = this.frame;
        if (frame === undefined) throw new Error("JPEG scan appears before the frame header");
        const scanComponents: FrameComponent[] = [];
        const componentCount = segment[0];
        for (let i = 0; i < componentCount; i++) {
            const entry = SCAN_COMPONENTS_OFFSET + i * SCAN_COMPONENT_BYTES;
            const id = segment[entry];
            const tableIds = segment[entry + 1];
            const component = frame.components.find(candidate => candidate.id === id);
            if (component === undefined) throw new Error(`JPEG scan references unknown component ${id}`);
            const dcTable = this.dcTables[tableIds >> 4];
            const acTable = this.acTables[tableIds & 15];
            const quantTable = this.quantTables[component.quantTableId];
            if (dcTable === undefined || acTable === undefined) throw new Error("JPEG scan references a Huffman table that was never defined");
            if (quantTable === undefined) throw new Error("JPEG scan references a quantization table that was never defined");
            component.dcTable = dcTable;
            component.acTable = acTable;
            component.dequantScale = aanDequantScale(quantTable);
            component.dcPredictor = 0;
            scanComponents.push(component);
        }
        const reader = new BitReader(this.bytes, dataOffset);
        if (scanComponents.length === 1) this.decodeNonInterleaved(reader, frame, scanComponents[0]);
        else this.decodeInterleaved(reader, frame, scanComponents);
        return reader.offsetOfNextMarker();
    }

    private decodeNonInterleaved(reader: BitReader, frame: Frame, component: FrameComponent): void {
        const componentWidth = Math.ceil(frame.width * component.horizontalSampling / frame.maxHorizontalSampling);
        const componentHeight = Math.ceil(frame.height * component.verticalSampling / frame.maxVerticalSampling);
        const blocksWide = Math.ceil(componentWidth / BLOCK_SIZE);
        const blocksHigh = Math.ceil(componentHeight / BLOCK_SIZE);
        const components = [component];
        let mcuIndex = 0;
        for (let blockY = 0; blockY < blocksHigh; blockY++) {
            for (let blockX = 0; blockX < blocksWide; blockX++) {
                this.restartIfDue(reader, mcuIndex++, components);
                this.decodeBlock(reader, component, blockX, blockY);
            }
        }
    }

    private decodeInterleaved(reader: BitReader, frame: Frame, components: FrameComponent[]): void {
        let mcuIndex = 0;
        for (let mcuY = 0; mcuY < frame.mcusPerColumn; mcuY++) {
            for (let mcuX = 0; mcuX < frame.mcusPerLine; mcuX++) {
                this.restartIfDue(reader, mcuIndex++, components);
                for (const component of components) {
                    for (let v = 0; v < component.verticalSampling; v++) {
                        for (let h = 0; h < component.horizontalSampling; h++) {
                            this.decodeBlock(reader, component, mcuX * component.horizontalSampling + h, mcuY * component.verticalSampling + v);
                        }
                    }
                }
            }
        }
    }

    private restartIfDue(reader: BitReader, mcuIndex: number, components: FrameComponent[]): void {
        if (this.restartInterval === 0 || mcuIndex === 0 || mcuIndex % this.restartInterval !== 0) return;
        reader.restart();
        for (const component of components) component.dcPredictor = 0;
    }

    private decodeBlock(reader: BitReader, component: FrameComponent, blockX: number, blockY: number): void {
        const coefficients = this.coefficients;
        const scale = component.dequantScale;
        const dcSize = component.dcTable.decode(reader);
        component.dcPredictor += dcSize === 0 ? 0 : reader.receiveExtend(dcSize);
        const dc = component.dcPredictor * scale[0];
        let hasAc = false;
        let k = 1;
        while (k < BLOCK_AREA) {
            const runSize = component.acTable.decode(reader);
            const size = runSize & 15;
            const run = runSize >> 4;
            if (size === 0) {
                if (run !== AC_ZERO_RUN_SYMBOL_RUN) break;
                k += AC_ZERO_RUN_COEFFICIENTS;
                continue;
            }
            k += run;
            if (k > LAST_COEFFICIENT) throw new Error("JPEG block has more than 64 coefficients (corrupt scan)");
            if (!hasAc) {
                coefficients.fill(0);
                hasAc = true;
            }
            coefficients[ZIGZAG_TO_NATURAL[k]] = reader.receiveExtend(size) * scale[k];
            k++;
        }
        const planeOffset = blockY * BLOCK_SIZE * component.planeWidth + blockX * BLOCK_SIZE;
        if (hasAc) {
            coefficients[0] = dc;
            inverseDctBlock(coefficients, component.plane, planeOffset, component.planeWidth);
        } else {
            fillBlock(clampToByte(dc * IDCT_OUTPUT_SCALE + SAMPLE_CENTER_PLUS_ROUNDING), component.plane, planeOffset, component.planeWidth);
        }
    }

    private toRgba(frame: Frame): DecodedImage {
        const {width, height, components} = frame;
        const rgba = new Uint8Array(width * height * RGBA_BYTES);
        const columnMaps = components.map(component => buildColumnMap(width, component.horizontalSampling, frame.maxHorizontalSampling));
        const rowOf = (component: FrameComponent, y: number) => Math.floor(y * component.verticalSampling / frame.maxVerticalSampling) * component.planeWidth;
        if (components.length === 1) {
            const [grey] = components;
            for (let y = 0, out = 0; y < height; y++) {
                const row = rowOf(grey, y);
                for (let x = 0; x < width; x++, out += RGBA_BYTES) {
                    const value = grey.plane[row + columnMaps[0][x]];
                    rgba[out] = rgba[out + 1] = rgba[out + 2] = value;
                    rgba[out + 3] = OPAQUE_ALPHA;
                }
            }
        } else if (components.length === YCC_CHANNELS) {
            const [first, second, third] = components;
            const storedAsRgb = this.adobeTransform === ADOBE_TRANSFORM_NONE || (this.adobeTransform === undefined && first.id === COMPONENT_ID_R && second.id === COMPONENT_ID_G && third.id === COMPONENT_ID_B);
            for (let y = 0, out = 0; y < height; y++) {
                const row0 = rowOf(first, y), row1 = rowOf(second, y), row2 = rowOf(third, y);
                for (let x = 0; x < width; x++, out += RGBA_BYTES) {
                    const a = first.plane[row0 + columnMaps[0][x]];
                    const b = second.plane[row1 + columnMaps[1][x]];
                    const c = third.plane[row2 + columnMaps[2][x]];
                    if (storedAsRgb) {
                        rgba[out] = a;
                        rgba[out + 1] = b;
                        rgba[out + 2] = c;
                    } else {
                        const cb = b - SAMPLE_CENTER, cr = c - SAMPLE_CENTER;
                        rgba[out] = clampToByte(a + ((YCC_CR_TO_R_FIXED * cr + YCC_FIXED_POINT_HALF) >> YCC_FIXED_POINT_BITS));
                        rgba[out + 1] = clampToByte(a - ((YCC_CB_TO_G_FIXED * cb + YCC_CR_TO_G_FIXED * cr + YCC_FIXED_POINT_HALF) >> YCC_FIXED_POINT_BITS));
                        rgba[out + 2] = clampToByte(a + ((YCC_CB_TO_B_FIXED * cb + YCC_FIXED_POINT_HALF) >> YCC_FIXED_POINT_BITS));
                    }
                    rgba[out + 3] = OPAQUE_ALPHA;
                }
            }
        } else {
            throw new Error(`JPEGs with ${components.length} components (CMYK/YCCK) are not supported; ${CONVERT_TO_PNG}`);
        }
        return {width, height, rgba};
    }
}

class HuffmanTable {
    private readonly lookaheadLength = new Uint8Array(HUFFMAN_LOOKAHEAD_ENTRIES);
    private readonly lookaheadValue = new Uint8Array(HUFFMAN_LOOKAHEAD_ENTRIES);
    private readonly maxCode = new Int32Array(HUFFMAN_MAX_CODE_LENGTH + 2);
    private readonly valueOffset = new Int32Array(HUFFMAN_MAX_CODE_LENGTH + 1);
    private readonly values: Uint8Array;

    public constructor(counts: Uint8Array, values: Uint8Array) {
        this.values = values;
        let code = 0, k = 0;
        for (let length = 1; length <= HUFFMAN_MAX_CODE_LENGTH; length++) {
            const count = counts[length - 1];
            if (count === 0) {
                this.maxCode[length] = -1;
            } else {
                this.valueOffset[length] = k - code;
                for (let i = 0; i < count; i++, code++, k++) {
                    if (length <= HUFFMAN_LOOKAHEAD_BITS) {
                        const shift = HUFFMAN_LOOKAHEAD_BITS - length;
                        const base = code << shift;
                        for (let j = 0; j < 1 << shift; j++) {
                            this.lookaheadLength[base + j] = length;
                            this.lookaheadValue[base + j] = values[k];
                        }
                    }
                }
                this.maxCode[length] = code - 1;
            }
            if (code > 1 << length) throw new Error("JPEG Huffman table is over-subscribed");
            code <<= 1;
        }
        this.maxCode[HUFFMAN_MAX_CODE_LENGTH + 1] = INT32_MAX;
    }

    public decode(reader: BitReader): number {
        const peek = reader.peekBits(HUFFMAN_LOOKAHEAD_BITS);
        const lookaheadLength = this.lookaheadLength[peek];
        if (lookaheadLength > 0) {
            reader.consume(lookaheadLength);
            return this.lookaheadValue[peek];
        }
        reader.consume(HUFFMAN_LOOKAHEAD_BITS);
        let code = peek;
        let length = HUFFMAN_LOOKAHEAD_BITS;
        while (code > this.maxCode[length]) {
            code = (code << 1) | reader.readBit();
            length++;
            if (length > HUFFMAN_MAX_CODE_LENGTH) throw new Error("JPEG scan contains an invalid Huffman code (corrupt data)");
        }
        return this.values[code + this.valueOffset[length]];
    }
}

class BitReader {
    private bitBuffer = 0;
    private bitCount = 0;
    private overrunBits = 0;
    private offset: number;

    public constructor(private readonly bytes: Uint8Array, offset: number) {
        this.offset = offset;
    }

    public peekBits(count: number): number {
        if (this.bitCount < count) this.fill();
        return (this.bitBuffer >>> (this.bitCount - count)) & ((1 << count) - 1);
    }

    public consume(count: number): void {
        this.bitCount -= count;
        if (this.bitCount < this.overrunBits) throw new Error("JPEG scan data is truncated");
    }

    public readBit(): number {
        const bit = this.peekBits(1);
        this.consume(1);
        return bit;
    }

    public readBits(count: number): number {
        const bits = this.peekBits(count);
        this.consume(count);
        return bits;
    }

    public receiveExtend(size: number): number {
        const bits = this.readBits(size);
        return bits < 1 << (size - 1) ? bits - (1 << size) + 1 : bits;
    }

    public restart(): void {
        this.bitBuffer = 0;
        this.bitCount = 0;
        this.overrunBits = 0;
        const marker = this.offsetOfNextMarker();
        const markerCode = this.bytes[marker + 1];
        this.offset = markerCode >= MARKER_RST0 && markerCode <= MARKER_RST7 ? marker + MARKER_BYTES : marker;
    }

    public offsetOfNextMarker(): number {
        const bytes = this.bytes;
        let offset = this.offset;
        while (offset + 1 < bytes.length) {
            if (bytes[offset] === MARKER_PREFIX && bytes[offset + 1] !== 0 && bytes[offset + 1] !== MARKER_PREFIX) return offset;
            offset++;
        }
        return bytes.length;
    }

    private fill(): void {
        const bytes = this.bytes;
        while (this.bitCount <= BIT_BUFFER_REFILL_LIMIT_BITS) {
            let byte = 0;
            if (this.offset >= bytes.length) {
                this.overrunBits += BITS_PER_BYTE;
            } else if (bytes[this.offset] === MARKER_PREFIX) {
                const next = bytes[this.offset + 1];
                if (next === 0) {
                    byte = MARKER_PREFIX;
                    this.offset += STUFFED_FF_BYTES;
                } else if (next === MARKER_PREFIX) {
                    this.offset++;
                    continue;
                }
            } else {
                byte = bytes[this.offset++];
            }
            this.bitBuffer = (this.bitBuffer << BITS_PER_BYTE) | byte;
            this.bitCount += BITS_PER_BYTE;
        }
    }
}

const EMPTY_SCALE = new Float32Array(BLOCK_AREA);
const EMPTY_TABLE = new HuffmanTable(new Uint8Array(HUFFMAN_MAX_CODE_LENGTH), new Uint8Array(0));

const AAN_SCALE = [1.0, 1.387039845, 1.306562965, 1.175875602, 1.0, 0.785694958, 0.541196100, 0.275899379];

const aanScaleByQuantTable = new WeakMap<Int32Array, Float32Array>();

function aanDequantScale(quantTable: Int32Array): Float32Array {
    let scale = aanScaleByQuantTable.get(quantTable);
    if (scale === undefined) {
        scale = new Float32Array(BLOCK_AREA);
        for (let k = 0; k < BLOCK_AREA; k++) {
            const natural = ZIGZAG_TO_NATURAL[k];
            scale[k] = quantTable[k] * AAN_SCALE[natural >> 3] * AAN_SCALE[natural & 7];
        }
        aanScaleByQuantTable.set(quantTable, scale);
    }
    return scale;
}

const idctWorkspace = new Float32Array(BLOCK_AREA);

function inverseDctBlock(input: Float32Array, plane: Uint8Array, planeOffset: number, planeWidth: number): void {
    const workspace = idctWorkspace;
    for (let column = 0; column < BLOCK_SIZE; column++) {
        inverseDct1d(input, column, BLOCK_SIZE, workspace, column, BLOCK_SIZE);
    }
    for (let row = 0; row < BLOCK_SIZE; row++) {
        inverseDct1d(workspace, row * BLOCK_SIZE, 1, input, row * BLOCK_SIZE, 1);
    }
    for (let row = 0; row < BLOCK_SIZE; row++) {
        const rowStart = planeOffset + row * planeWidth;
        const inputStart = row * BLOCK_SIZE;
        for (let column = 0; column < BLOCK_SIZE; column++) {
            plane[rowStart + column] = clampToByte(input[inputStart + column] * IDCT_OUTPUT_SCALE + SAMPLE_CENTER_PLUS_ROUNDING);
        }
    }
}

function inverseDct1d(input: Float32Array, inputStart: number, inputStride: number, output: Float32Array, outputStart: number, outputStride: number): void {
    const in0 = input[inputStart], in1 = input[inputStart + inputStride], in2 = input[inputStart + inputStride * 2], in3 = input[inputStart + inputStride * 3];
    const in4 = input[inputStart + inputStride * 4], in5 = input[inputStart + inputStride * 5], in6 = input[inputStart + inputStride * 6], in7 = input[inputStart + inputStride * 7];

    const even10 = in0 + in4;
    const even11 = in0 - in4;
    const even13 = in2 + in6;
    const even12 = (in2 - in6) * AAN_SQRT2 - even13;
    const even0 = even10 + even13;
    const even3 = even10 - even13;
    const even1 = even11 + even12;
    const even2 = even11 - even12;

    const z13 = in5 + in3;
    const z10 = in5 - in3;
    const z11 = in1 + in7;
    const z12 = in1 - in7;
    const odd7 = z11 + z13;
    const odd11 = (z11 - z13) * AAN_SQRT2;
    const z5 = (z10 + z12) * AAN_2_COS_PI_8;
    const odd10 = AAN_2_COS_PI_8_MINUS_COS_3PI_8 * z12 - z5;
    const odd12 = -AAN_2_COS_PI_8_PLUS_COS_3PI_8 * z10 + z5;
    const odd6 = odd12 - odd7;
    const odd5 = odd11 - odd6;
    const odd4 = odd10 + odd5;

    output[outputStart] = even0 + odd7;
    output[outputStart + outputStride * 7] = even0 - odd7;
    output[outputStart + outputStride] = even1 + odd6;
    output[outputStart + outputStride * 6] = even1 - odd6;
    output[outputStart + outputStride * 2] = even2 + odd5;
    output[outputStart + outputStride * 5] = even2 - odd5;
    output[outputStart + outputStride * 4] = even3 + odd4;
    output[outputStart + outputStride * 3] = even3 - odd4;
}

function fillBlock(value: number, plane: Uint8Array, planeOffset: number, planeWidth: number): void {
    for (let row = 0; row < BLOCK_SIZE; row++) {
        const rowStart = planeOffset + row * planeWidth;
        plane.fill(value, rowStart, rowStart + BLOCK_SIZE);
    }
}

function buildColumnMap(width: number, sampling: number, maxSampling: number): Int32Array {
    const map = new Int32Array(width);
    for (let x = 0; x < width; x++) map[x] = Math.floor(x * sampling / maxSampling);
    return map;
}

function isUnsupportedFrameMarker(marker: number): boolean {
    return marker >= MARKER_SOF0 && marker <= MARKER_SOF15 && marker !== MARKER_DHT && marker !== MARKER_JPG && marker !== MARKER_DAC;
}

function clampToByte(value: number): number {
    return value < 0 ? 0 : value > BYTE_MAX ? BYTE_MAX : value | 0;
}

function readUint16(bytes: Uint8Array, offset: number): number {
    return (bytes[offset] << BITS_PER_BYTE) | bytes[offset + 1];
}
