import {MalformedNetworkMessageError} from "./malformedNetworkMessageError";

const DEFAULT_INITIAL_CAPACITY_BYTES = 4096;
const GROWTH_FACTOR = 2;
const U8_BYTES = 1;
const U32_BYTES = 4;
const F32_BYTES = 4;
const MAX_U8 = 0xff;
const MAX_U32 = 0xffffffff;
const VARUINT_RADIX = 0x80;
const VARUINT_PAYLOAD_MASK = 0x7f;
const VARUINT_CONTINUATION = 0x80;
const MAX_VARUINT_BYTES = 8;
const ZIGZAG_FACTOR = 2;
export const MIN_VARINT = -4503599627370496;
export const MAX_VARINT = 4503599627370495;
const LITTLE_ENDIAN = true;
const UTF8 = "utf-8";
const FATAL_ON_INVALID_UTF8 = {fatal: true};
const NO_BYTES = 0;

function requireUnsigned(value: number, max: number, what: string): void {
    if (!Number.isInteger(value) || value < 0 || value > max) throw new RangeError(`${what} must be an integer from 0 to ${max}, got ${value}`);
}

export function zigzagOf(value: number): number {
    return value >= 0 ? value * ZIGZAG_FACTOR : -value * ZIGZAG_FACTOR - 1;
}

export function unzigzagOf(zigzag: number): number {
    return zigzag % ZIGZAG_FACTOR === 0 ? zigzag / ZIGZAG_FACTOR : -(zigzag + 1) / ZIGZAG_FACTOR;
}

export function varuintByteCount(value: number): number {
    let bytes = U8_BYTES;
    for (let remaining = value; remaining >= VARUINT_RADIX; remaining = Math.floor(remaining / VARUINT_RADIX)) bytes++;
    return bytes;
}

export class NetworkByteWriter {
    private buffer: Uint8Array;
    private view: DataView;
    private offset = 0;
    private readonly encoder = new TextEncoder();

    public constructor(initialCapacityBytes: number = DEFAULT_INITIAL_CAPACITY_BYTES) {
        this.buffer = new Uint8Array(initialCapacityBytes);
        this.view = new DataView(this.buffer.buffer);
    }

    public get length(): number {
        return this.offset;
    }

    public get capacity(): number {
        return this.buffer.length;
    }

    public reset(): void {
        this.offset = 0;
    }

    public bytes(): Uint8Array {
        return this.buffer.subarray(0, this.offset);
    }

    public u8(value: number): void {
        requireUnsigned(value, MAX_U8, "a u8");
        this.reserve(U8_BYTES);
        this.buffer[this.offset++] = value;
    }

    public u32(value: number): void {
        requireUnsigned(value, MAX_U32, "a u32");
        this.reserve(U32_BYTES);
        this.view.setUint32(this.offset, value, LITTLE_ENDIAN);
        this.offset += U32_BYTES;
    }

    public f32(value: number): void {
        this.reserve(F32_BYTES);
        this.view.setFloat32(this.offset, value, LITTLE_ENDIAN);
        this.offset += F32_BYTES;
    }

    public varuint(value: number): void {
        if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`a varuint must be a non-negative safe integer, got ${value}`);
        this.reserve(MAX_VARUINT_BYTES);
        let remaining = value;
        while (remaining >= VARUINT_RADIX) {
            this.buffer[this.offset++] = (remaining % VARUINT_RADIX) | VARUINT_CONTINUATION;
            remaining = Math.floor(remaining / VARUINT_RADIX);
        }
        this.buffer[this.offset++] = remaining;
    }

    public varint(value: number): void {
        if (!Number.isInteger(value) || value < MIN_VARINT || value > MAX_VARINT) throw new RangeError(`a varint must be an integer from ${MIN_VARINT} to ${MAX_VARINT}, got ${value}`);
        this.varuint(zigzagOf(value));
    }

    public copyFrom(source: NetworkByteWriter, start: number, end: number): void {
        this.reserve(end - start);
        for (let i = start; i < end; i++) this.buffer[this.offset++] = source.buffer[i];
    }

    public append(bytes: Uint8Array): void {
        this.reserve(bytes.length);
        this.buffer.set(bytes, this.offset);
        this.offset += bytes.length;
    }

    public cutTo(length: number): void {
        this.offset = length;
    }

    public string(text: string): void {
        const utf8 = this.encoder.encode(text);
        this.varuint(utf8.length);
        this.reserve(utf8.length);
        this.buffer.set(utf8, this.offset);
        this.offset += utf8.length;
    }

    private reserve(bytes: number): void {
        const needed = this.offset + bytes;
        if (needed <= this.buffer.length) return;
        const grown = new Uint8Array(Math.max(needed, this.buffer.length * GROWTH_FACTOR));
        grown.set(this.buffer.subarray(0, this.offset));
        this.buffer = grown;
        this.view = new DataView(grown.buffer);
    }
}

export class NetworkByteReader {
    private bytes: Uint8Array;
    private view: DataView;
    private offset = 0;
    private readonly decoder = new TextDecoder(UTF8, FATAL_ON_INVALID_UTF8);

    public constructor(private readonly label: string) {
        this.bytes = new Uint8Array(NO_BYTES);
        this.view = new DataView(this.bytes.buffer);
    }

    public get remaining(): number {
        return this.bytes.length - this.offset;
    }

    public reset(bytes: Uint8Array): void {
        this.bytes = bytes;
        this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        this.offset = 0;
    }

    public u8(): number {
        this.require(U8_BYTES);
        return this.bytes[this.offset++];
    }

    public u32(): number {
        this.require(U32_BYTES);
        const value = this.view.getUint32(this.offset, LITTLE_ENDIAN);
        this.offset += U32_BYTES;
        return value;
    }

    public f32(): number {
        this.require(F32_BYTES);
        const value = this.view.getFloat32(this.offset, LITTLE_ENDIAN);
        this.offset += F32_BYTES;
        return value;
    }

    public varuint(): number {
        let value = 0;
        let scale = 1;
        for (let i = 0; i < MAX_VARUINT_BYTES; i++) {
            const byte = this.u8();
            value += (byte & VARUINT_PAYLOAD_MASK) * scale;
            if (byte < VARUINT_CONTINUATION) {
                if (!Number.isSafeInteger(value)) throw this.malformed(`holds a varuint above the largest safe integer`);
                return value;
            }
            scale *= VARUINT_RADIX;
        }
        throw this.malformed(`holds a varuint longer than ${MAX_VARUINT_BYTES} bytes`);
    }

    public varint(): number {
        return unzigzagOf(this.varuint());
    }

    public string(): string {
        const length = this.varuint();
        this.require(length);
        const utf8 = this.bytes.subarray(this.offset, this.offset + length);
        this.offset += length;
        try {
            return this.decoder.decode(utf8);
        } catch {
            throw this.malformed("holds invalid UTF-8");
        }
    }

    public finish(): void {
        if (this.remaining > 0) throw this.malformed(`has ${this.remaining} trailing bytes`);
    }

    public malformed(problem: string): MalformedNetworkMessageError {
        return new MalformedNetworkMessageError(`a ${this.bytes.length}-byte ${this.label} ${problem}`);
    }

    private require(bytes: number): void {
        if (this.offset + bytes > this.bytes.length) throw this.malformed(`is truncated at byte ${this.offset}`);
    }
}
