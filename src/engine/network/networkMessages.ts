import {MalformedNetworkMessageError} from "./malformedNetworkMessageError";
import {MAX_VARINT, MIN_VARINT, unzigzagOf, varuintByteCount, zigzagOf} from "./networkBytes";

export {MalformedNetworkMessageError} from "./malformedNetworkMessageError";

export const NETWORK_PROTOCOL_VERSION = 5;
export const UNKNOWN_REPLICATION_HASH = 0;
export const UNKNOWN_INPUT_COMMAND_HASH = 0;
export const NO_REPORTED_INPUT_TICK = 0;
export const NO_REPORTED_INPUT_MARGIN_TICKS = 0;

export const NetworkMessageKind = {
    Hello: 1,
    Welcome: 2,
    Reject: 3,
    LoadScene: 4,
    Snapshot: 5,
    InputCommands: 6,
} as const;

export type NetworkMessageKind = typeof NetworkMessageKind[keyof typeof NetworkMessageKind];

export const NetworkRejectReason = {
    ProtocolMismatch: 1,
    ReplicationMismatch: 2,
    InputCommandMismatch: 3,
} as const;

export type NetworkRejectReason = typeof NetworkRejectReason[keyof typeof NetworkRejectReason];

export interface HelloMessage {
    readonly kind: typeof NetworkMessageKind.Hello;
    readonly protocolVersion: number;
    readonly replicationHash: number;
    readonly inputCommandHash: number;
}

export interface WelcomeMessage {
    readonly kind: typeof NetworkMessageKind.Welcome;
    readonly connectionId: number;
    readonly scenePath: string;
}

export interface RejectMessage {
    readonly kind: typeof NetworkMessageKind.Reject;
    readonly reason: NetworkRejectReason;
    readonly detail: string;
}

export interface LoadSceneMessage {
    readonly kind: typeof NetworkMessageKind.LoadScene;
    readonly scenePath: string;
}

export interface SnapshotMessage {
    readonly kind: typeof NetworkMessageKind.Snapshot;
    readonly reportedInputTick: number;
    readonly inputMarginTicks: number;
    readonly lateInputCount: number;
    readonly payload: Uint8Array;
}

export interface InputCommandsMessage {
    readonly kind: typeof NetworkMessageKind.InputCommands;
    readonly payload: Uint8Array;
}

export type NetworkMessage = HelloMessage | WelcomeMessage | RejectMessage | LoadSceneMessage | SnapshotMessage | InputCommandsMessage;

const KIND_OFFSET = 0;
const KIND_BYTES = 1;
const U8_BYTES = 1;
const U16_BYTES = 2;
const U32_BYTES = 4;
const MAX_U16 = 0xffff;
const MAX_U32 = 0xffffffff;
const NO_BYTES = 0;
const VARUINT_RADIX = 0x80;
const VARUINT_PAYLOAD_MASK = 0x7f;
const VARUINT_CONTINUATION = 0x80;
const MAX_VARUINT_BYTES = 8;
const LITTLE_ENDIAN = true;
const UTF8 = "utf-8";
const FATAL_ON_INVALID_UTF8 = {fatal: true};

function kindName(kind: number): string {
    switch (kind) {
        case NetworkMessageKind.Hello:
            return "Hello";
        case NetworkMessageKind.Welcome:
            return "Welcome";
        case NetworkMessageKind.Reject:
            return "Reject";
        case NetworkMessageKind.LoadScene:
            return "LoadScene";
        case NetworkMessageKind.Snapshot:
            return "Snapshot";
        case NetworkMessageKind.InputCommands:
            return "InputCommands";
        default:
            return `kind ${kind}`;
    }
}

function isRejectReason(value: number): value is NetworkRejectReason {
    switch (value) {
        case NetworkRejectReason.ProtocolMismatch:
        case NetworkRejectReason.ReplicationMismatch:
        case NetworkRejectReason.InputCommandMismatch:
            return true;
        default:
            return false;
    }
}

function rejectReasonOf(value: number): NetworkRejectReason {
    if (!isRejectReason(value)) throw new MalformedNetworkMessageError(`a Reject message has unknown reason ${value}`);
    return value;
}

function requireUnsigned(value: number, max: number, field: string): number {
    if (!Number.isInteger(value) || value < 0 || value > max) throw new RangeError(`${field} must be an integer from 0 to ${max}, got ${value}`);
    return value;
}

function requireVarint(value: number, field: string): number {
    if (!Number.isInteger(value) || value < MIN_VARINT || value > MAX_VARINT) throw new RangeError(`${field} must be an integer from ${MIN_VARINT} to ${MAX_VARINT}, got ${value}`);
    return value;
}

class PayloadWriter {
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

    public bytes(bytes: Uint8Array): this {
        this.payload.set(bytes, this.offset);
        this.offset += bytes.length;
        return this;
    }
}

function stringBytes(utf8: Uint8Array): number {
    return U32_BYTES + utf8.length;
}

class PayloadReader {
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

    public finish(): void {
        const trailing = this.payload.length - this.offset;
        if (trailing > 0) throw new MalformedNetworkMessageError(`a ${this.kind} message has ${trailing} trailing bytes`);
    }

    private require(bytes: number, field: string): void {
        if (this.offset + bytes <= this.payload.length) return;
        throw new MalformedNetworkMessageError(`a ${this.payload.length}-byte ${this.kind} message is truncated in ${field}`);
    }
}

function encodeSnapshot(message: SnapshotMessage): Uint8Array {
    const reportedInputTick = requireUnsigned(message.reportedInputTick, Number.MAX_SAFE_INTEGER, "Snapshot.reportedInputTick");
    const lateInputCount = requireUnsigned(message.lateInputCount, Number.MAX_SAFE_INTEGER, "Snapshot.lateInputCount");
    const isReported = reportedInputTick !== NO_REPORTED_INPUT_TICK;
    const margin = isReported ? zigzagOf(requireVarint(message.inputMarginTicks, "Snapshot.inputMarginTicks")) : NO_REPORTED_INPUT_MARGIN_TICKS;
    const marginBytes = isReported ? varuintByteCount(margin) : NO_BYTES;
    const writer = new PayloadWriter(message.kind, varuintByteCount(reportedInputTick) + marginBytes + varuintByteCount(lateInputCount) + message.payload.length);
    writer.varuint(reportedInputTick);
    if (isReported) writer.varuint(margin);
    return writer.varuint(lateInputCount).bytes(message.payload).payload;
}

export class NetworkMessageCodec {
    private readonly encoder = new TextEncoder();
    private readonly decoder = new TextDecoder(UTF8, FATAL_ON_INVALID_UTF8);

    public encode(message: NetworkMessage): Uint8Array {
        switch (message.kind) {
            case NetworkMessageKind.Hello:
                return new PayloadWriter(message.kind, U16_BYTES + U32_BYTES + U32_BYTES)
                    .u16(requireUnsigned(message.protocolVersion, MAX_U16, "Hello.protocolVersion"))
                    .u32(requireUnsigned(message.replicationHash, MAX_U32, "Hello.replicationHash"))
                    .u32(requireUnsigned(message.inputCommandHash, MAX_U32, "Hello.inputCommandHash")).payload;
            case NetworkMessageKind.Welcome: {
                const scenePath = this.encoder.encode(message.scenePath);
                return new PayloadWriter(message.kind, U32_BYTES + stringBytes(scenePath))
                    .u32(requireUnsigned(message.connectionId, MAX_U32, "Welcome.connectionId")).string(scenePath).payload;
            }
            case NetworkMessageKind.Reject: {
                const detail = this.encoder.encode(message.detail);
                return new PayloadWriter(message.kind, U8_BYTES + stringBytes(detail)).u8(message.reason).string(detail).payload;
            }
            case NetworkMessageKind.LoadScene: {
                const scenePath = this.encoder.encode(message.scenePath);
                return new PayloadWriter(message.kind, stringBytes(scenePath)).string(scenePath).payload;
            }
            case NetworkMessageKind.Snapshot:
                return encodeSnapshot(message);
            case NetworkMessageKind.InputCommands:
                return new PayloadWriter(message.kind, message.payload.length).bytes(message.payload).payload;
        }
    }

    public decode(payload: Uint8Array): NetworkMessage {
        if (payload.length < KIND_BYTES) throw new MalformedNetworkMessageError("received an empty message");
        const kind = payload[KIND_OFFSET];
        const reader = new PayloadReader(payload, kindName(kind), this.decoder);
        const message = this.decodeBody(kind, reader);
        reader.finish();
        return message;
    }

    private decodeHello(reader: PayloadReader): HelloMessage {
        const kind = NetworkMessageKind.Hello;
        const protocolVersion = reader.u16("protocolVersion");
        if (protocolVersion !== NETWORK_PROTOCOL_VERSION) {
            reader.rest();
            return {kind, protocolVersion, replicationHash: UNKNOWN_REPLICATION_HASH, inputCommandHash: UNKNOWN_INPUT_COMMAND_HASH};
        }
        const replicationHash = reader.u32("replicationHash");
        return {kind, protocolVersion, replicationHash, inputCommandHash: reader.u32("inputCommandHash")};
    }

    private decodeSnapshot(reader: PayloadReader): SnapshotMessage {
        const kind = NetworkMessageKind.Snapshot;
        const reportedInputTick = reader.varuint("reportedInputTick");
        const isReported = reportedInputTick !== NO_REPORTED_INPUT_TICK;
        const inputMarginTicks = isReported ? unzigzagOf(reader.varuint("inputMarginTicks")) : NO_REPORTED_INPUT_MARGIN_TICKS;
        const lateInputCount = reader.varuint("lateInputCount");
        return {kind, reportedInputTick, inputMarginTicks, lateInputCount, payload: reader.rest()};
    }

    private decodeBody(kind: number, reader: PayloadReader): NetworkMessage {
        switch (kind) {
            case NetworkMessageKind.Hello:
                return this.decodeHello(reader);
            case NetworkMessageKind.Welcome:
                return {kind, connectionId: reader.u32("connectionId"), scenePath: reader.string("scenePath")};
            case NetworkMessageKind.Reject:
                return {kind, reason: rejectReasonOf(reader.u8("reason")), detail: reader.string("detail")};
            case NetworkMessageKind.LoadScene:
                return {kind, scenePath: reader.string("scenePath")};
            case NetworkMessageKind.Snapshot:
                return this.decodeSnapshot(reader);
            case NetworkMessageKind.InputCommands:
                return {kind, payload: reader.rest()};
            default:
                throw new MalformedNetworkMessageError(`received a message of unknown kind ${kind}`);
        }
    }
}
