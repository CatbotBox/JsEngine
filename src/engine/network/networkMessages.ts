export const NETWORK_PROTOCOL_VERSION = 1;

export const NetworkMessageKind = {
    Hello: 1,
    Welcome: 2,
    Reject: 3,
    LoadScene: 4,
} as const;

export type NetworkMessageKind = typeof NetworkMessageKind[keyof typeof NetworkMessageKind];

export const NetworkRejectReason = {
    ProtocolMismatch: 1,
} as const;

export type NetworkRejectReason = typeof NetworkRejectReason[keyof typeof NetworkRejectReason];

export interface HelloMessage {
    readonly kind: typeof NetworkMessageKind.Hello;
    readonly protocolVersion: number;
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

export type NetworkMessage = HelloMessage | WelcomeMessage | RejectMessage | LoadSceneMessage;

export class MalformedNetworkMessageError extends Error {
    public override readonly name = "MalformedNetworkMessageError";
}

const KIND_OFFSET = 0;
const KIND_BYTES = 1;
const U8_BYTES = 1;
const U16_BYTES = 2;
const U32_BYTES = 4;
const MAX_U16 = 0xffff;
const MAX_U32 = 0xffffffff;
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
        default:
            return `kind ${kind}`;
    }
}

function isRejectReason(value: number): value is NetworkRejectReason {
    switch (value) {
        case NetworkRejectReason.ProtocolMismatch:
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

    public string(utf8: Uint8Array): this {
        this.u32(utf8.length);
        this.payload.set(utf8, this.offset);
        this.offset += utf8.length;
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

    public finish(): void {
        const trailing = this.payload.length - this.offset;
        if (trailing > 0) throw new MalformedNetworkMessageError(`a ${this.kind} message has ${trailing} trailing bytes`);
    }

    private require(bytes: number, field: string): void {
        if (this.offset + bytes <= this.payload.length) return;
        throw new MalformedNetworkMessageError(`a ${this.payload.length}-byte ${this.kind} message is truncated in ${field}`);
    }
}

export class NetworkMessageCodec {
    private readonly encoder = new TextEncoder();
    private readonly decoder = new TextDecoder(UTF8, FATAL_ON_INVALID_UTF8);

    public encode(message: NetworkMessage): Uint8Array {
        switch (message.kind) {
            case NetworkMessageKind.Hello:
                return new PayloadWriter(message.kind, U16_BYTES)
                    .u16(requireUnsigned(message.protocolVersion, MAX_U16, "Hello.protocolVersion")).payload;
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

    private decodeBody(kind: number, reader: PayloadReader): NetworkMessage {
        switch (kind) {
            case NetworkMessageKind.Hello:
                return {kind, protocolVersion: reader.u16("protocolVersion")};
            case NetworkMessageKind.Welcome:
                return {kind, connectionId: reader.u32("connectionId"), scenePath: reader.string("scenePath")};
            case NetworkMessageKind.Reject:
                return {kind, reason: rejectReasonOf(reader.u8("reason")), detail: reader.string("detail")};
            case NetworkMessageKind.LoadScene:
                return {kind, scenePath: reader.string("scenePath")};
            default:
                throw new MalformedNetworkMessageError(`received a message of unknown kind ${kind}`);
        }
    }
}
