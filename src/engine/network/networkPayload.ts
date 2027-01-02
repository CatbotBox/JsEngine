import {MalformedNetworkMessageError} from "./malformedNetworkMessageError";
import type {NetworkMessageKind} from "./networkMessages";

export const KIND_OFFSET = 0;
export const KIND_BYTES = 1;
export const U8_BYTES = 1;
export const U16_BYTES = 2;
export const U32_BYTES = 4;

const VARUINT_RADIX = 0x80;
const VARUINT_PAYLOAD_MASK = 0x7f;
const VARUINT_CONTINUATION = 0x80;
const MAX_VARUINT_BYTES = 8;
const LITTLE_ENDIAN = true;

export class PayloadWriter {
    public readonly payload: Uint8Array;
    private readonly view: DataView;
    private offset = KIND_BYTES;

    public constructor(kind: NetworkMessageKind, bodyBytes: number) {
        this.payload = new Uint8Array(KIND_BYTES + bodyBytes);
        this.view = new DataView(this.payload.buffer);
        this.payload[KIND_OFFSET] = kind;
    }

    public u8(value: number): this {
        this.view.setUint8(this.offset, value);
        this.offset += U8_BYTES;
        return this;
    }

    public u16(value: number): this {
        this.view.setUint16(this.offset, value, LITTLE_ENDIAN);
        this.offset += U16_BYTES;
        return this;
    }

    public u32(value: number): this {
        this.view.setUint32(this.offset, value, LITTLE_ENDIAN);
        this.offset += U32_BYTES;
        return this;
    }

    public varuint(value: number): this {
        let remaining = value;
        while (remaining >= VARUINT_RADIX) {
            this.payload[this.offset++] = (remaining % VARUINT_RADIX) | VARUINT_CONTINUATION;
            remaining = Math.floor(remaining / VARUINT_RADIX);
        }
        this.payload[this.offset++] = remaining;
        return this;
    }

    public string(utf8: Uint8Array): this {
        this.u32(utf8.length);
        return this.bytes(utf8);
    }

    public shortBytes(bytes: Uint8Array): this {
        return this.u8(bytes.length).bytes(bytes);
    }

    public bytes(bytes: Uint8Array): this {
        this.payload.set(bytes, this.offset);
        this.offset += bytes.length;
        return this;
    }
}

export function stringBytes(utf8: Uint8Array): number {
    return U32_BYTES + utf8.length;
}

export class PayloadReader {
    private readonly view: DataView;
    private offset = KIND_BYTES;

    public constructor(private readonly payload: Uint8Array, private readonly kind: string, private readonly decoder: TextDecoder) {
        this.view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
    }

    public u8(field: string): number {
        this.require(U8_BYTES, field);
        const value = this.view.getUint8(this.offset);
        this.offset += U8_BYTES;
        return value;
    }

    public u16(field: string): number {
        this.require(U16_BYTES, field);
        const value = this.view.getUint16(this.offset, LITTLE_ENDIAN);
        this.offset += U16_BYTES;
        return value;
    }

    public u32(field: string): number {
        this.require(U32_BYTES, field);
        const value = this.view.getUint32(this.offset, LITTLE_ENDIAN);
        this.offset += U32_BYTES;
        return value;
    }

    public varuint(field: string): number {
        let value = 0;
        let scale = 1;
        for (let i = 0; i < MAX_VARUINT_BYTES; i++) {
            const byte = this.u8(field);
            value += (byte & VARUINT_PAYLOAD_MASK) * scale;
            if (byte < VARUINT_CONTINUATION) {
                if (!Number.isSafeInteger(value)) throw new MalformedNetworkMessageError(`a ${this.kind} message holds a number above the largest safe integer in ${field}`);
                return value;
            }
            scale *= VARUINT_RADIX;
        }
        throw new MalformedNetworkMessageError(`a ${this.kind} message holds a number longer than ${MAX_VARUINT_BYTES} bytes in ${field}`);
    }

    public string(field: string): string {
        const length = this.u32(`the length of ${field}`);
        this.require(length, field);
        const bytes = this.payload.subarray(this.offset, this.offset + length);
        this.offset += length;
        try {
            return this.decoder.decode(bytes);
        } catch {
            throw new MalformedNetworkMessageError(`a ${this.kind} message holds invalid UTF-8 in ${field}`);
        }
    }

    public rest(): Uint8Array {
        const rest = this.payload.subarray(this.offset);
        this.offset = this.payload.length;
        return rest;
    }

    public shortBytes(field: string): Uint8Array {
        const length = this.u8(`the length of ${field}`);
        this.require(length, field);
        this.offset += length;
        return this.payload.slice(this.offset - length, this.offset);
    }

    public finish(): void {
        const trailing = this.payload.length - this.offset;
        if (trailing > 0) throw new MalformedNetworkMessageError(`a ${this.kind} message has ${trailing} trailing bytes`);
    }

    private require(bytes: number, field: string): void {
        if (this.offset + bytes <= this.payload.length) return;
        throw new MalformedNetworkMessageError(`a ${this.payload.length}-byte ${this.kind} message is truncated in ${field}`);
    }
}
