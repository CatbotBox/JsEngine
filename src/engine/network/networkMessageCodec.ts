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
import type {HelloMessage, NetworkMessage, PlayerProofMessage, SnapshotMessage} from "./networkMessages";
import {KIND_BYTES, KIND_OFFSET, PayloadReader, PayloadWriter, stringBytes, U16_BYTES, U32_BYTES, U8_BYTES} from "./networkPayload";

const MAX_U8 = 0xff;
const MAX_U16 = 0xffff;
const YES = 1;
const NO = 0;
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
        case NetworkMessageKind.PlayerChallenge:
            return "PlayerChallenge";
        case NetworkMessageKind.PlayerProof:
            return "PlayerProof";
        case NetworkMessageKind.Leave:
            return "Leave";
        case NetworkMessageKind.MoveCodeRequest:
            return "MoveCodeRequest";
        case NetworkMessageKind.MoveCode:
            return "MoveCode";
        case NetworkMessageKind.KindMessage:
            return "KindMessage";
        case NetworkMessageKind.PrivateState:
            return "PrivateState";
        case NetworkMessageKind.TilePieces:
            return "TilePieces";
        default:
            return `kind ${kind}`;
    }
}

function isRejectReason(value: number): value is NetworkRejectReason {
    return value >= NetworkRejectReason.ProtocolMismatch && value <= NetworkRejectReason.Dismissed;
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

function shortBytesSize(bytes: Uint8Array): number {
    return U8_BYTES + bytes.length;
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
            case NetworkMessageKind.Hello: {
                const tag = message.playerTagOrNone ?? new Uint8Array(NO_BYTES);
                return new PayloadWriter(message.kind, U16_BYTES + U32_BYTES + U32_BYTES + shortBytesSize(tag))
                    .u16(requireUnsigned(message.protocolVersion, MAX_U16, "Hello.protocolVersion"))
                    .u32(requireUnsigned(message.replicationHash, MAX_U32, "Hello.replicationHash"))
                    .u32(requireUnsigned(message.inputCommandHash, MAX_U32, "Hello.inputCommandHash")).shortBytes(tag).payload;
            }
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
            case NetworkMessageKind.PrivateState:
            case NetworkMessageKind.TilePieces:
                return new PayloadWriter(message.kind, message.payload.length).bytes(message.payload).payload;
            case NetworkMessageKind.KindMessage:
                return new PayloadWriter(message.kind, U8_BYTES + message.payload.length).u8(requireUnsigned(message.number, MAX_U8, "KindMessage.number")).bytes(message.payload).payload;
            case NetworkMessageKind.PlayerChallenge:
                return new PayloadWriter(message.kind, shortBytesSize(message.nonce) + U8_BYTES).shortBytes(message.nonce).u8(message.isKnown ? YES : NO).payload;
            case NetworkMessageKind.PlayerProof: {
                const verifier = message.verifierOrNone ?? new Uint8Array(NO_BYTES), code = this.encoder.encode(message.moveCode);
                return new PayloadWriter(message.kind, shortBytesSize(message.proof) + shortBytesSize(verifier) + shortBytesSize(code))
                    .shortBytes(message.proof).shortBytes(verifier).shortBytes(code).payload;
            }
            case NetworkMessageKind.MoveCode: {
                const code = this.encoder.encode(message.code);
                return new PayloadWriter(message.kind, shortBytesSize(code) + U32_BYTES).shortBytes(code).u32(requireUnsigned(message.validMs, MAX_U32, "MoveCode.validMs")).payload;
            }
            case NetworkMessageKind.Leave:
            case NetworkMessageKind.MoveCodeRequest:
                return new PayloadWriter(message.kind, NO_BYTES).payload;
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
        const inputCommandHash = reader.u32("inputCommandHash"), tag = reader.shortBytes("playerTag");
        return {kind, protocolVersion, replicationHash, inputCommandHash, ...(tag.length === NO_BYTES ? {} : {playerTagOrNone: tag})};
    }

    private decodeSnapshot(reader: PayloadReader): SnapshotMessage {
        const kind = NetworkMessageKind.Snapshot;
        const reportedInputTick = reader.varuint("reportedInputTick");
        const isReported = reportedInputTick !== NO_REPORTED_INPUT_TICK;
        const inputMarginTicks = isReported ? unzigzagOf(reader.varuint("inputMarginTicks")) : NO_REPORTED_INPUT_MARGIN_TICKS;
        const lateInputCount = reader.varuint("lateInputCount");
        return {kind, reportedInputTick, inputMarginTicks, lateInputCount, payload: reader.rest()};
    }

    private decodePlayerProof(reader: PayloadReader): PlayerProofMessage {
        const proof = reader.shortBytes("proof"), verifier = reader.shortBytes("verifier");
        return {kind: NetworkMessageKind.PlayerProof, proof, verifierOrNone: verifier.length === NO_BYTES ? undefined : verifier, moveCode: this.shortText(reader, "moveCode")};
    }

    private shortText(reader: PayloadReader, field: string): string {
        try {
            return this.decoder.decode(reader.shortBytes(field));
        } catch (error) {
            if (error instanceof MalformedNetworkMessageError) throw error;
            throw new MalformedNetworkMessageError(`a message holds invalid UTF-8 in ${field}`);
        }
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
            case NetworkMessageKind.PrivateState:
            case NetworkMessageKind.TilePieces:
                return {kind, payload: reader.rest()};
            case NetworkMessageKind.KindMessage:
                return {kind, number: reader.u8("number"), payload: reader.rest()};
            case NetworkMessageKind.PlayerChallenge:
                return {kind, nonce: reader.shortBytes("nonce"), isKnown: reader.u8("isKnown") !== NO};
            case NetworkMessageKind.PlayerProof:
                return this.decodePlayerProof(reader);
            case NetworkMessageKind.MoveCode:
                return {kind, code: this.shortText(reader, "code"), validMs: reader.u32("validMs")};
            case NetworkMessageKind.Leave:
            case NetworkMessageKind.MoveCodeRequest:
                return {kind};
            default:
                throw new MalformedNetworkMessageError(`received a message of unknown kind ${kind}`);
        }
    }
}
