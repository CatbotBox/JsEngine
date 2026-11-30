import {describe, expect, test} from "../testing/harness";
import {MalformedNetworkMessageError, NETWORK_PROTOCOL_VERSION, NetworkMessageCodec, NetworkMessageKind, NetworkRejectReason} from "./networkMessages";
import type {NetworkMessage} from "./networkMessages";

const SCENE_PATH = "scenes/arène.scene.json";
const CONNECTION_ID = 0xfffffffe;
const UNKNOWN_KIND = 9;
const UNKNOWN_REJECT_REASON = 200;
const KIND_BYTES = 1;
const HELLO_BYTES = 3;
const WELCOME_SCENE_PATH_LENGTH_OFFSET = 5;
const LITTLE_ENDIAN = true;
const LONGER_THAN_SENT = 100;
const INVALID_UTF8_BYTE = 0xff;
const LENGTH_PREFIXED_ONE_BYTE = [1, 0, 0, 0, INVALID_UTF8_BYTE];
const TRAILING_BYTE = 7;
const TOO_LARGE_VERSION = 0x10000;

const MESSAGES: readonly NetworkMessage[] = [
    {kind: NetworkMessageKind.Hello, protocolVersion: NETWORK_PROTOCOL_VERSION},
    {kind: NetworkMessageKind.Welcome, connectionId: CONNECTION_ID, scenePath: SCENE_PATH},
    {kind: NetworkMessageKind.Welcome, connectionId: 1, scenePath: ""},
    {kind: NetworkMessageKind.Reject, reason: NetworkRejectReason.ProtocolMismatch, detail: "server speaks 1"},
    {kind: NetworkMessageKind.LoadScene, scenePath: SCENE_PATH},
];

function failureOf(decode: () => unknown): string {
    try {
        decode();
    } catch (error) {
        expect(error instanceof MalformedNetworkMessageError).toBe(true);
        return (error as Error).message;
    }
    return "(no error)";
}

describe("network messages", () => {
    test("every message survives an encode and decode", () => {
        const codec = new NetworkMessageCodec();
        for (const message of MESSAGES) expect(codec.decode(codec.encode(message))).toEqual(message);
    });

    test("byte 0 is the kind and numbers are little-endian", () => {
        const codec = new NetworkMessageCodec();
        expect(Array.from(codec.encode({kind: NetworkMessageKind.Hello, protocolVersion: 0x0201}))).toEqual([NetworkMessageKind.Hello, 0x01, 0x02]);
        const welcome = codec.encode({kind: NetworkMessageKind.Welcome, connectionId: 0x04030201, scenePath: "ab"});
        expect(Array.from(welcome)).toEqual([NetworkMessageKind.Welcome, 1, 2, 3, 4, 2, 0, 0, 0, 97, 98]);
    });

    test("decodes a message that sits inside a larger buffer", () => {
        const codec = new NetworkMessageCodec();
        const encoded = codec.encode(MESSAGES[1]);
        const framed = new Uint8Array(KIND_BYTES + encoded.length);
        framed.set(encoded, KIND_BYTES);
        expect(codec.decode(framed.subarray(KIND_BYTES))).toEqual(MESSAGES[1]);
    });

    test("an empty, truncated or unknown message is reported as malformed", () => {
        const codec = new NetworkMessageCodec();
        expect(failureOf(() => codec.decode(new Uint8Array(0)))).toBe("received an empty message");
        const hello = codec.encode(MESSAGES[0]);
        expect(hello.length).toBe(HELLO_BYTES);
        expect(failureOf(() => codec.decode(hello.subarray(0, HELLO_BYTES - 1)))).toBe("a 2-byte Hello message is truncated in protocolVersion");
        const welcome = codec.encode(MESSAGES[1]).slice();
        new DataView(welcome.buffer).setUint32(WELCOME_SCENE_PATH_LENGTH_OFFSET, LONGER_THAN_SENT, LITTLE_ENDIAN);
        expect(failureOf(() => codec.decode(welcome))).toBe(`a ${welcome.length}-byte Welcome message is truncated in scenePath`);
        expect(failureOf(() => codec.decode(new Uint8Array([UNKNOWN_KIND])))).toBe(`received a message of unknown kind ${UNKNOWN_KIND}`);
    });

    test("an unknown reject reason, invalid UTF-8 or trailing bytes are malformed", () => {
        const codec = new NetworkMessageCodec();
        expect(failureOf(() => codec.decode(new Uint8Array([NetworkMessageKind.Reject, UNKNOWN_REJECT_REASON, 0, 0, 0, 0]))))
            .toBe(`a Reject message has unknown reason ${UNKNOWN_REJECT_REASON}`);
        expect(failureOf(() => codec.decode(new Uint8Array([NetworkMessageKind.LoadScene, ...LENGTH_PREFIXED_ONE_BYTE]))))
            .toBe("a LoadScene message holds invalid UTF-8 in scenePath");
        expect(failureOf(() => codec.decode(new Uint8Array([...codec.encode(MESSAGES[0]), TRAILING_BYTE]))))
            .toBe("a Hello message has 1 trailing bytes");
    });

    test("encoding a number outside its field's range throws", () => {
        const codec = new NetworkMessageCodec();
        expect(() => codec.encode({kind: NetworkMessageKind.Hello, protocolVersion: TOO_LARGE_VERSION})).toThrow("Hello.protocolVersion must be an integer from 0 to 65535");
    });
});
