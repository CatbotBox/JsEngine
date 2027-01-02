import {describe, expect, test} from "../testing/harness";
import {snapshotWithoutInputReport} from "../testing/handDrivenServer";
import {malformedMessageOf} from "../testing/malformedMessages";
import {NetworkMessageCodec} from "./networkMessageCodec";
import {NETWORK_PROTOCOL_VERSION, NetworkMessageKind, NetworkRejectReason, UNKNOWN_INPUT_COMMAND_HASH, UNKNOWN_REPLICATION_HASH} from "./networkMessages";
import type {NetworkMessage} from "./networkMessages";

const SCENE_PATH = "scenes/arène.scene.json";
const CONNECTION_ID = 0xfffffffe;
const REPLICATION_HASH = 0xfedcba98;
const INPUT_COMMAND_HASH = 0x0badcafe;
const UNKNOWN_KIND = 99;
const UNKNOWN_REJECT_REASON = 200;
const KIND_BYTES = 1;
const HELLO_BYTES = 12;
const HELLO_BEFORE_INPUT_HASH_BYTES = 7;
const EMPTY_INPUT_REPORT_BYTES = 2;
const REPORTED_INPUT_TICK = 300;
const LATE_INPUT_MARGIN_TICKS = -3;
const LATE_INPUT_COUNT = 129;
const REPORT_WITHOUT_LATE_COUNT_BYTES = 4;
const WELCOME_SCENE_PATH_LENGTH_OFFSET = 5;
const LITTLE_ENDIAN = true;
const LONGER_THAN_SENT = 100;
const INVALID_UTF8_BYTE = 0xff;
const LENGTH_PREFIXED_ONE_BYTE = [1, 0, 0, 0, INVALID_UTF8_BYTE];
const TRAILING_BYTE = 7;
const TOO_LARGE_VERSION = 0x10000;
const TOO_LARGE_HASH = 0x100000000;
const FIRST_PROTOCOL_VERSION = 1;
const SNAPSHOT_BODY = [9, 8, 7];

const MESSAGES: readonly NetworkMessage[] = [
    {kind: NetworkMessageKind.Hello, protocolVersion: NETWORK_PROTOCOL_VERSION, replicationHash: REPLICATION_HASH, inputCommandHash: INPUT_COMMAND_HASH},
    {kind: NetworkMessageKind.Welcome, connectionId: CONNECTION_ID, scenePath: SCENE_PATH},
    {kind: NetworkMessageKind.Welcome, connectionId: 1, scenePath: ""},
    {kind: NetworkMessageKind.Reject, reason: NetworkRejectReason.ProtocolMismatch, detail: "server speaks 1"},
    {kind: NetworkMessageKind.Reject, reason: NetworkRejectReason.ReplicationMismatch, detail: "other schemas"},
    {kind: NetworkMessageKind.Reject, reason: NetworkRejectReason.InputCommandMismatch, detail: "other input commands"},
    {kind: NetworkMessageKind.LoadScene, scenePath: SCENE_PATH},
    {kind: NetworkMessageKind.InputCommands, payload: new Uint8Array([4, 5])},
    {kind: NetworkMessageKind.GameMessage, payload: new Uint8Array([6])},
    {kind: NetworkMessageKind.Hello, protocolVersion: NETWORK_PROTOCOL_VERSION, replicationHash: REPLICATION_HASH, inputCommandHash: INPUT_COMMAND_HASH, playerTagOrNone: new Uint8Array([1, 2, 3])},
    {kind: NetworkMessageKind.PlayerChallenge, nonce: new Uint8Array([4, 5]), isKnown: true},
    {kind: NetworkMessageKind.PlayerProof, proof: new Uint8Array([6]), verifierOrNone: new Uint8Array([7, 8]), moveCode: "ABCD2345"},
    {kind: NetworkMessageKind.PlayerProof, proof: new Uint8Array([6]), verifierOrNone: undefined, moveCode: ""},
    {kind: NetworkMessageKind.Leave},
    {kind: NetworkMessageKind.MoveCodeRequest},
    {kind: NetworkMessageKind.MoveCode, code: "ABCD-2345", validMs: 600_000},
    {kind: NetworkMessageKind.KindMessage, number: 255, payload: new Uint8Array([9])},
    snapshotWithoutInputReport(new Uint8Array(0)),
];

describe("network messages", () => {
    test("every message survives an encode and decode, also from inside a larger buffer", () => {
        const codec = new NetworkMessageCodec();
        for (const message of MESSAGES) {
            const framed = new Uint8Array([UNKNOWN_KIND, ...codec.encode(message)]);
            expect(codec.decode(framed.subarray(KIND_BYTES))).toEqual(message);
        }
    });

    test("byte 0 is the kind and numbers are little-endian", () => {
        const codec = new NetworkMessageCodec();
        const hello = codec.encode({kind: NetworkMessageKind.Hello, protocolVersion: NETWORK_PROTOCOL_VERSION, replicationHash: 0x04030201, inputCommandHash: 0x08070605});
        expect(Array.from(hello)).toEqual([NetworkMessageKind.Hello, NETWORK_PROTOCOL_VERSION, 0, 1, 2, 3, 4, 5, 6, 7, 8, 0]);
        const welcome = codec.encode({kind: NetworkMessageKind.Welcome, connectionId: 0x04030201, scenePath: "ab"});
        expect(Array.from(welcome)).toEqual([NetworkMessageKind.Welcome, 1, 2, 3, 4, 2, 0, 0, 0, 97, 98]);
        const inputs = codec.encode({kind: NetworkMessageKind.InputCommands, payload: new Uint8Array([4, 5])});
        expect(Array.from(inputs)).toEqual([NetworkMessageKind.InputCommands, 4, 5]);
    });

    test("a Hello of another protocol version decodes its version and skips the rest, so the server can reject it", () => {
        const codec = new NetworkMessageCodec();
        expect(codec.decode(new Uint8Array([NetworkMessageKind.Hello, FIRST_PROTOCOL_VERSION, 0])))
            .toEqual({
                kind: NetworkMessageKind.Hello,
                protocolVersion: FIRST_PROTOCOL_VERSION,
                replicationHash: UNKNOWN_REPLICATION_HASH,
                inputCommandHash: UNKNOWN_INPUT_COMMAND_HASH,
            });
    });

    test("a Snapshot frames its payload after an empty input report and decodes as a view without a copy", () => {
        const codec = new NetworkMessageCodec();
        const encoded = codec.encode(snapshotWithoutInputReport(new Uint8Array(SNAPSHOT_BODY)));
        expect(Array.from(encoded)).toEqual([NetworkMessageKind.Snapshot, 0, 0, ...SNAPSHOT_BODY]);
        const decoded = codec.decode(encoded);
        if (decoded.kind !== NetworkMessageKind.Snapshot) throw new Error(`decoded kind ${decoded.kind}`);
        expect(Array.from(decoded.payload)).toEqual(SNAPSHOT_BODY);
        expect(decoded.payload.buffer).toBe(encoded.buffer);
        expect(decoded.payload.byteOffset).toBe(encoded.byteOffset + KIND_BYTES + EMPTY_INPUT_REPORT_BYTES);
    });

    test("a Snapshot's input report carries the reported tick, a signed margin and the late count as varints", () => {
        const codec = new NetworkMessageCodec();
        const message: NetworkMessage = {
            kind: NetworkMessageKind.Snapshot,
            reportedInputTick: REPORTED_INPUT_TICK,
            inputMarginTicks: LATE_INPUT_MARGIN_TICKS,
            lateInputCount: LATE_INPUT_COUNT,
            payload: new Uint8Array(SNAPSHOT_BODY),
        };
        const encoded = codec.encode(message);
        expect(Array.from(encoded.subarray(0, KIND_BYTES + REPORT_WITHOUT_LATE_COUNT_BYTES))).toEqual([NetworkMessageKind.Snapshot, 0xac, 0x02, 5, 0x81]);
        expect(codec.decode(encoded)).toEqual(message);
        expect(malformedMessageOf(() => codec.decode(encoded.subarray(0, 2)))).toBe("a 2-byte Snapshot message is truncated in reportedInputTick");
    });

    test("an empty, truncated or unknown message is reported as malformed", () => {
        const codec = new NetworkMessageCodec();
        expect(malformedMessageOf(() => codec.decode(new Uint8Array(0)))).toBe("received an empty message");
        const hello = codec.encode(MESSAGES[0]);
        expect(hello.length).toBe(HELLO_BYTES);
        expect(malformedMessageOf(() => codec.decode(hello.subarray(0, HELLO_BYTES - 1)))).toBe("a 11-byte Hello message is truncated in the length of playerTag");
        expect(malformedMessageOf(() => codec.decode(hello.subarray(0, HELLO_BEFORE_INPUT_HASH_BYTES - 1)))).toBe("a 6-byte Hello message is truncated in replicationHash");
        expect(malformedMessageOf(() => codec.decode(hello.subarray(0, KIND_BYTES + 1)))).toBe("a 2-byte Hello message is truncated in protocolVersion");
        const welcome = codec.encode(MESSAGES[1]).slice();
        new DataView(welcome.buffer).setUint32(WELCOME_SCENE_PATH_LENGTH_OFFSET, LONGER_THAN_SENT, LITTLE_ENDIAN);
        expect(malformedMessageOf(() => codec.decode(welcome))).toBe(`a ${welcome.length}-byte Welcome message is truncated in scenePath`);
        expect(malformedMessageOf(() => codec.decode(new Uint8Array([UNKNOWN_KIND])))).toBe(`received a message of unknown kind ${UNKNOWN_KIND}`);
    });

    test("an unknown reject reason, invalid UTF-8 or trailing bytes are malformed", () => {
        const codec = new NetworkMessageCodec();
        expect(malformedMessageOf(() => codec.decode(new Uint8Array([NetworkMessageKind.Reject, UNKNOWN_REJECT_REASON, 0, 0, 0, 0]))))
            .toBe(`a Reject message has unknown reason ${UNKNOWN_REJECT_REASON}`);
        expect(malformedMessageOf(() => codec.decode(new Uint8Array([NetworkMessageKind.LoadScene, ...LENGTH_PREFIXED_ONE_BYTE]))))
            .toBe("a LoadScene message holds invalid UTF-8 in scenePath");
        expect(malformedMessageOf(() => codec.decode(new Uint8Array([...codec.encode(MESSAGES[0]), TRAILING_BYTE]))))
            .toBe("a Hello message has 1 trailing bytes");
    });

    test("encoding a number outside its field's range throws", () => {
        const codec = new NetworkMessageCodec();
        expect(() => codec.encode({kind: NetworkMessageKind.Hello, protocolVersion: TOO_LARGE_VERSION, replicationHash: REPLICATION_HASH, inputCommandHash: INPUT_COMMAND_HASH}))
            .toThrow("Hello.protocolVersion must be an integer from 0 to 65535");
        expect(() => codec.encode({kind: NetworkMessageKind.Hello, protocolVersion: NETWORK_PROTOCOL_VERSION, replicationHash: TOO_LARGE_HASH, inputCommandHash: INPUT_COMMAND_HASH}))
            .toThrow("Hello.replicationHash must be an integer from 0 to 4294967295");
        expect(() => codec.encode({kind: NetworkMessageKind.Hello, protocolVersion: NETWORK_PROTOCOL_VERSION, replicationHash: REPLICATION_HASH, inputCommandHash: TOO_LARGE_HASH}))
            .toThrow("Hello.inputCommandHash must be an integer from 0 to 4294967295");
    });
});
