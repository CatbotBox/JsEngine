import {MalformedNetworkMessageError} from "./malformedNetworkMessageError";
import {MAX_VARINT, MIN_VARINT, unzigzagOf, varuintByteCount, zigzagOf} from "./networkBytes";
import {
    NETWORK_PROTOCOL_VERSION,
    NetworkMessageKind,
    NetworkRejectReason,
    NO_REPORTED_INPUT_MARGIN_TICKS,
    NO_REPORTED_INPUT_TICK,
    UNKNOWN_INPUT_COMMAND_HASH,
    UNKNOWN_REPLICATION_HASH,
} from "./networkMessages";
import type {HelloMessage, NetworkMessage, SnapshotMessage} from "./networkMessages";
import {KIND_BYTES, KIND_OFFSET, PayloadReader, PayloadWriter, stringBytes, U16_BYTES, U32_BYTES, U8_BYTES} from "./networkPayload";

const MAX_U16 = 0xffff;
const MAX_U32 = 0xffffffff;
const NO_BYTES = 0;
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
        case NetworkMessageKind.RestartNotice:
            return "RestartNotice";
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
            case NetworkMessageKind.RestartNotice:
                return new PayloadWriter(message.kind, U16_BYTES).u16(requireUnsigned(message.seconds, MAX_U16, "RestartNotice.seconds")).payload;
            case NetworkMessageKind.Snapshot:
                return encodeSnapshot(message);
            case NetworkMessageKind.InputCommands:
            case NetworkMessageKind.GameMessage:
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
            case NetworkMessageKind.RestartNotice:
                return {kind, seconds: reader.u16("seconds")};
            case NetworkMessageKind.Snapshot:
                return this.decodeSnapshot(reader);
            case NetworkMessageKind.InputCommands:
            case NetworkMessageKind.GameMessage:
                return {kind, payload: reader.rest()};
            default:
                throw new MalformedNetworkMessageError(`received a message of unknown kind ${kind}`);
        }
    }
}
