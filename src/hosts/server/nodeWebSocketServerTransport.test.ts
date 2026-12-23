import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import type * as Net from "net";
import {Mulberry32Random} from "../../engine/math/randomSource";
import {
    NetworkCloseReason,
    NetworkLink,
    NetworkLinkState,
    WEBSOCKET_MESSAGE_TOO_BIG_CODE,
    WEBSOCKET_NORMAL_CLOSURE_CODE,
    WebSocketClientTransport,
} from "../../engine/network";
import type {NetworkListener, NetworkTransportConnection, WebSocketConstructor} from "../../engine/network";
import {NodeWebSocketServerTransport} from "./nodeWebSocketServerTransport";
import {WEBSOCKET_PROTOCOL_ERROR_CODE, WEBSOCKET_UNSUPPORTED_DATA_CODE, webSocketFrame, WebSocketFrameReader, WebSocketOpcode} from "./webSocketFrames";

const net = require("net") as typeof Net;

const LOOPBACK = "127.0.0.1";
const ANY_FREE_PORT = 0;
const OTHER_PORT = 1;
const MAX_MESSAGE_BYTES = 70_000;
const MAX_UNSENT_BYTES = 200_000;
const LARGE_MESSAGE_BYTES = 66_000;
const LARGE_CONTROL_BYTES = 126;
const SIXTEEN_BIT_MESSAGE_BYTES = 300;
const FIN = 0x80;
const MASK_KEY = [0x12, 0x34, 0x56, 0x78];
const MASK_BIT = 0x80;
const SECOND_BYTE = 1;
const UNKNOWN_OPCODE = 0x3;
const RESERVED_BIT = 0x40;
const NOT_FINAL = 0x7F;
const RANDOM_SEED = 7;
const LARGEST_SPLIT_BYTES = 9;
const BYTE_VALUES = 256;
const WAIT_TIMEOUT_MS = 5_000;
const POLL_MS = 2;
const CLOSE_GRACE_MS = 50;
const PROTOCOL_KEY = "dGhlIHNhbXBsZSBub25jZQ==";
const PROTOCOL_ACCEPT = "s3pPLMBiTxaQ9kYGzzhZRbK+xOo=";
const HEADERS_END = "\r\n\r\n";
const LARGE_LENGTH_OF_4_GIB = [FIN | WebSocketOpcode.Binary, MASK_BIT | 127, 0, 0, 0, 1, 0, 0, 0, 0, ...MASK_KEY];

function patterned(length: number): Uint8Array {
    return Uint8Array.from({length}, (_, index) => index % BYTE_VALUES);
}

function bytesOf(...values: number[]): Uint8Array {
    return Uint8Array.from(values);
}

function joined(...parts: readonly Uint8Array[]): Uint8Array {
    return new Uint8Array(Buffer.concat(parts));
}

function clientFrame(opcode: WebSocketOpcode, payload: Uint8Array): Uint8Array {
    const unmasked = webSocketFrame(opcode, payload);
    const headerBytes = unmasked.length - payload.length;
    const masked = payload.map((value, index) => value ^ MASK_KEY[index % MASK_KEY.length]);
    const frame = joined(unmasked.subarray(0, headerBytes), bytesOf(...MASK_KEY), masked);
    frame[SECOND_BYTE] |= MASK_BIT;
    return frame;
}

function firstFragment(payload: Uint8Array): Uint8Array {
    return unfinished(clientFrame(WebSocketOpcode.Binary, payload));
}

function unfinished(frame: Uint8Array): Uint8Array {
    frame[0] &= NOT_FINAL;
    return frame;
}

function closePayload(code: number, reason: string): Uint8Array {
    const header = new Uint8Array(2);
    new DataView(header.buffer).setUint16(0, code);
    return joined(header, new TextEncoder().encode(reason));
}

interface ReadFrames {
    readonly messages: number[][];
    readonly pings: number[][];
    readonly ends: (readonly [string, number, string])[];
}

function framesReadFrom(chunks: readonly Uint8Array[]): ReadFrames {
    const read: ReadFrames = {messages: [], pings: [], ends: []};
    const reader = new WebSocketFrameReader({
        message: bytes => read.messages.push([...bytes]),
        ping: payload => read.pings.push([...payload]),
        peerClosed: (code, reason) => read.ends.push(["closed", code, reason]),
        refused: (code, detail) => read.ends.push(["refused", code, detail]),
    }, MAX_MESSAGE_BYTES);
    for (const chunk of chunks) reader.read(chunk);
    return read;
}

function refusalOf(...chunks: Uint8Array[]): readonly [string, number, string] {
    const read = framesReadFrom([...chunks, clientFrame(WebSocketOpcode.Binary, bytesOf(1))]);
    expect([read.messages.length, read.pings.length, read.ends.length]).toEqual([0, 0, 1]);
    return read.ends[0];
}

function randomlySplit(bytes: Uint8Array, random: Mulberry32Random): Uint8Array[] {
    const chunks: Uint8Array[] = [];
    for (let start = 0; start < bytes.length;) {
        const end = start + 1 + Math.floor(random.next() * LARGEST_SPLIT_BYTES);
        chunks.push(bytes.subarray(start, end));
        start = end;
    }
    return chunks;
}

describe("the frames a WebSocket server reads", () => {
    test("messages of every length form and in fragments arrive whole and in order, however the bytes are split", () => {
        const long = patterned(LARGE_MESSAGE_BYTES), middle = patterned(SIXTEEN_BIT_MESSAGE_BYTES);
        const stream = joined(
            clientFrame(WebSocketOpcode.Binary, bytesOf(1, 2, 3)),
            clientFrame(WebSocketOpcode.Binary, middle),
            clientFrame(WebSocketOpcode.Binary, bytesOf()),
            firstFragment(bytesOf(4)),
            clientFrame(WebSocketOpcode.Ping, bytesOf(9)),
            unfinished(clientFrame(WebSocketOpcode.Continuation, bytesOf())),
            clientFrame(WebSocketOpcode.Pong, bytesOf()),
            clientFrame(WebSocketOpcode.Continuation, bytesOf(5, 6)),
            clientFrame(WebSocketOpcode.Binary, long),
            clientFrame(WebSocketOpcode.Close, closePayload(WEBSOCKET_NORMAL_CLOSURE_CODE, "done")),
            clientFrame(WebSocketOpcode.Binary, bytesOf(7)),
        );
        const expected: ReadFrames = {messages: [[1, 2, 3], [...middle], [], [4, 5, 6], [...long]], pings: [[9]], ends: [["closed", WEBSOCKET_NORMAL_CLOSURE_CODE, "done"]]};
        expect(framesReadFrom([stream])).toEqual(expected);
        expect(framesReadFrom(randomlySplit(stream, new Mulberry32Random(RANDOM_SEED)))).toEqual(expected);
    });

    test("frames that break the protocol end the connection, and nothing after them is read", () => {
        const unmasked = webSocketFrame(WebSocketOpcode.Binary, bytesOf(1));
        const reserved = clientFrame(WebSocketOpcode.Binary, bytesOf(1));
        reserved[0] |= RESERVED_BIT;
        const unknown = clientFrame(WebSocketOpcode.Binary, bytesOf(1));
        unknown[0] = FIN | UNKNOWN_OPCODE;
        const broken: readonly (readonly [string, Uint8Array[]])[] = [
            ["frames from clients must be masked", [unmasked]],
            ["reserved bits are set", [reserved]],
            [`unknown opcode ${UNKNOWN_OPCODE}`, [unknown]],
            ["control frames must be short and unfragmented", [unfinished(clientFrame(WebSocketOpcode.Ping, bytesOf()))]],
            ["control frames must be short and unfragmented", [clientFrame(WebSocketOpcode.Ping, new Uint8Array(LARGE_CONTROL_BYTES))]],
            ["a continuation frame arrived outside a message", [clientFrame(WebSocketOpcode.Continuation, bytesOf(1))]],
            ["a new message started inside a fragmented one", [firstFragment(bytesOf(1)), clientFrame(WebSocketOpcode.Binary, bytesOf(2))]],
            ["a close frame holds no whole code", [clientFrame(WebSocketOpcode.Close, bytesOf(3))]],
        ];
        for (const [detail, chunks] of broken) expect(refusalOf(...chunks)).toEqual(["refused", WEBSOCKET_PROTOCOL_ERROR_CODE, detail]);
    });

    test("text is refused", () => {
        expect(refusalOf(clientFrame(WebSocketOpcode.Text, bytesOf(65))).slice(0, 2)).toEqual(["refused", WEBSOCKET_UNSUPPORTED_DATA_CODE]);
    });

    test("a message above the cap is refused by its announced length, in one frame or across fragments", () => {
        const header = clientFrame(WebSocketOpcode.Binary, new Uint8Array(MAX_MESSAGE_BYTES + 1)).subarray(0, 14);
        expect(refusalOf(header)[1]).toBe(WEBSOCKET_MESSAGE_TOO_BIG_CODE);
        expect(refusalOf(bytesOf(...LARGE_LENGTH_OF_4_GIB))[1]).toBe(WEBSOCKET_MESSAGE_TOO_BIG_CODE);
        const half = new Uint8Array(MAX_MESSAGE_BYTES / 2);
        expect(refusalOf(firstFragment(half), unfinished(clientFrame(WebSocketOpcode.Continuation, half)), clientFrame(WebSocketOpcode.Continuation, bytesOf(1)))[1]).toBe(WEBSOCKET_MESSAGE_TOO_BIG_CODE);
        expect(framesReadFrom([clientFrame(WebSocketOpcode.Binary, new Uint8Array(MAX_MESSAGE_BYTES))]).messages[0].length).toBe(MAX_MESSAGE_BYTES);
    });
});

interface Accepted {
    readonly connection: NetworkTransportConnection;
    readonly received: number[][];
    readonly closes: (readonly [NetworkCloseReason, string])[];
    opened: boolean;
}

let transport: NodeWebSocketServerTransport;
let listener: NetworkListener;
let accepted: Accepted[];

const sleep = (ms: number): Promise<void> => new Promise(done => setTimeout(done, ms));

async function waitUntil(condition: () => boolean): Promise<boolean> {
    const deadline = performance.now() + WAIT_TIMEOUT_MS;
    while (!condition()) {
        if (performance.now() > deadline) return false;
        await sleep(POLL_MS);
    }
    return true;
}

function accept(connection: NetworkTransportConnection) {
    const each: Accepted = {connection, received: [], closes: [], opened: false};
    accepted.push(each);
    return {
        opened: () => void (each.opened = true),
        received: (message: Uint8Array) => void each.received.push([...message]),
        closed: (reason: NetworkCloseReason, detail: string) => void each.closes.push([reason, detail]),
    };
}

interface RawClient {
    readonly socket: Net.Socket;
    readonly bytes: () => Uint8Array;
    readonly text: () => string;
    readonly ended: () => boolean;
    readonly closed: () => boolean;
}

function rawClient(sent: string | Uint8Array): RawClient {
    const chunks: Uint8Array[] = [];
    let ended = false, closed = false;
    const socket = net.connect({port: listener.port, host: LOOPBACK, allowHalfOpen: true}, () => socket.write(sent));
    socket.on("data", chunk => chunks.push(chunk));
    socket.on("error", () => undefined);
    socket.on("close", () => closed = true);
    socket.on("end", () => ended = true);
    const bytes = (): Uint8Array => new Uint8Array(Buffer.concat(chunks));
    return {socket, bytes, text: () => Buffer.from(bytes()).toString("latin1"), ended: () => ended, closed: () => closed};
}

function upgradeText(changed: Readonly<Record<string, string>> = {}): string {
    const headers = {Host: LOOPBACK, Upgrade: "websocket", Connection: "Upgrade", "Sec-WebSocket-Key": PROTOCOL_KEY, "Sec-WebSocket-Version": "13", ...changed};
    return `GET / HTTP/1.1\r\n${Object.entries(headers).map(([name, value]) => `${name}: ${value}`).join("\r\n")}${HEADERS_END}`;
}

async function upgraded(firstFrames: Uint8Array = bytesOf()): Promise<{readonly client: RawClient; readonly server: Accepted; readonly frames: () => number[]}> {
    const client = rawClient(joined(new TextEncoder().encode(upgradeText()), firstFrames));
    expect(await waitUntil(() => client.text().includes(HEADERS_END) && accepted.length > 0)).toBe(true);
    const headerBytes = client.text().indexOf(HEADERS_END) + HEADERS_END.length;
    return {client, server: accepted[accepted.length - 1], frames: () => [...client.bytes().subarray(headerBytes)]};
}

function runtimeWebSocket(): WebSocketConstructor {
    return (globalThis as unknown as {WebSocket: WebSocketConstructor}).WebSocket;
}

describe("the node WebSocket server transport", () => {
    beforeEach(async () => {
        accepted = [];
        transport = await NodeWebSocketServerTransport.bind(ANY_FREE_PORT, {hostname: LOOPBACK, maxMessageBytes: MAX_MESSAGE_BYTES, maxUnsentBytes: MAX_UNSENT_BYTES, closeGraceMs: CLOSE_GRACE_MS});
        listener = transport.listen(ANY_FREE_PORT, accept);
    });

    afterEach(() => transport.close());

    test("the engine's own client and links talk over it in both directions, and each side hears the other close", async () => {
        const client = new NetworkLink(() => performance.now()), other = new NetworkLink(() => performance.now());
        const own = await NodeWebSocketServerTransport.bind(ANY_FREE_PORT, {hostname: LOOPBACK});
        const serverLinks: NetworkLink[] = [];
        const {port, close} = own.listen(ANY_FREE_PORT, connection => {
            const link = new NetworkLink(() => performance.now());
            link.accept(connection);
            serverLinks.push(link);
            return link;
        });
        for (const link of [client, other]) link.connect(new WebSocketClientTransport(runtimeWebSocket()), `ws://${LOOPBACK}:${port}`);
        expect(await waitUntil(() => client.state === NetworkLinkState.Open && other.state === NetworkLinkState.Open && serverLinks.length === 2)).toBe(true);
        const large = patterned(LARGE_MESSAGE_BYTES);
        client.send(large);
        client.send(bytesOf(7));
        const heard: number[][] = [];
        const drain = (link: NetworkLink): void => {
            for (let payload = link.receive(); payload !== undefined; payload = link.receive()) heard.push([...payload]);
        };
        expect(await waitUntil(() => (serverLinks.forEach(drain), heard.length === 2))).toBe(true);
        expect(heard).toEqual([[...large], [7]]);
        heard.length = 0;
        for (const link of serverLinks) link.send(large);
        expect(await waitUntil(() => (drain(client), drain(other), heard.length === 2))).toBe(true);
        expect(heard).toEqual([[...large], [...large]]);
        client.close();
        expect(await waitUntil(() => serverLinks.filter(link => link.closeReason === NetworkCloseReason.ClosedByPeer).length === 1)).toBe(true);
        close();
        expect(await waitUntil(() => other.state === NetworkLinkState.Closed)).toBe(true);
        expect([other.closeReason, serverLinks.map(link => link.closeReason).sort()]).toEqual([NetworkCloseReason.ClosedByPeer, [NetworkCloseReason.ClosedByPeer, NetworkCloseReason.ClosedLocally]]);
    });

    test("the handshake answers the key as the protocol says, and frames sent right behind it arrive", async () => {
        const {client, server, frames} = await upgraded(clientFrame(WebSocketOpcode.Binary, bytesOf(1, 2)));
        expect(client.text().startsWith("HTTP/1.1 101 ")).toBe(true);
        expect(client.text().includes(`Sec-WebSocket-Accept: ${PROTOCOL_ACCEPT}\r\n`)).toBe(true);
        expect(await waitUntil(() => server.received.length === 1)).toBe(true);
        expect([server.opened, server.received]).toEqual([true, [[1, 2]]]);
        client.socket.write(clientFrame(WebSocketOpcode.Ping, bytesOf(5)));
        const pong = [FIN | WebSocketOpcode.Pong, 1, 5];
        expect(await waitUntil(() => frames().length === pong.length)).toBe(true);
        expect(frames()).toEqual(pong);
        client.socket.destroy();
    });

    test("requests that aren't a WebSocket handshake are refused and accept nothing", async () => {
        const refused: readonly (readonly [string, string])[] = [
            [`GET / HTTP/1.1\r\nHost: ${LOOPBACK}${HEADERS_END}`, "HTTP/1.1 426 "],
            [upgradeText({Upgrade: "h2c"}), "HTTP/1.1 4"],
            [upgradeText({"Sec-WebSocket-Key": "short"}), "HTTP/1.1 400 "],
            [upgradeText({"Sec-WebSocket-Version": "8"}), "HTTP/1.1 426 "],
        ];
        for (const [request, status] of refused) {
            const client = rawClient(request);
            expect(await waitUntil(() => client.text().includes(HEADERS_END))).toBe(true);
            expect(client.text().slice(0, status.length)).toBe(status);
            client.socket.destroy();
        }
        expect(accepted.length).toBe(0);
    });

    test("a broken frame closes with its code and is reported once, and the socket goes though the client keeps its side open", async () => {
        const {client, server, frames} = await upgraded(webSocketFrame(WebSocketOpcode.Binary, bytesOf(1)));
        expect(await waitUntil(() => client.ended())).toBe(true);
        expect(frames()).toEqual([FIN | WebSocketOpcode.Close, 2, ...closePayload(WEBSOCKET_PROTOCOL_ERROR_CODE, "")]);
        server.connection.send(bytesOf(1));
        expect(await waitUntil(() => {
            client.socket.write(clientFrame(WebSocketOpcode.Binary, bytesOf(1)));
            return client.closed();
        })).toBe(true);
        expect([server.received, server.closes]).toEqual([[], [[NetworkCloseReason.MalformedMessage, "frames from clients must be masked"]]]);
    });

    test("a client that hangs up without a close frame is reported as lost", async () => {
        const {client, server} = await upgraded();
        client.socket.end();
        expect(await waitUntil(() => server.closes.length === 1)).toBe(true);
        expect(server.closes[0][0]).toBe(NetworkCloseReason.TransportError);
        client.socket.destroy();
    });

    test("a client that stops reading is cut off once too many bytes wait for it, and others aren't held up", async () => {
        const slow = await upgraded();
        const quick = await upgraded();
        slow.client.socket.pause();
        const message = patterned(LARGE_MESSAGE_BYTES);
        let sent = 0;
        expect(await waitUntil(() => {
            slow.server.connection.send(message);
            sent += message.length;
            return slow.server.closes.length > 0;
        })).toBe(true);
        expect(slow.server.closes).toEqual([[NetworkCloseReason.TransportError, `the other side reads too slowly: more than ${MAX_UNSENT_BYTES} bytes wait to be sent to it`]]);
        expect(sent > MAX_UNSENT_BYTES).toBe(true);
        quick.server.connection.send(bytesOf(1));
        expect(await waitUntil(() => quick.frames().length === 3)).toBe(true);
        slow.client.socket.destroy();
        quick.client.socket.destroy();
    });

    test("a port in use is named, and a transport listens once, on the port it holds", async () => {
        let failure = "";
        await NodeWebSocketServerTransport.bind(listener.port, {hostname: LOOPBACK}).catch((error: Error) => failure = error.message);
        expect(failure).toBe(`port ${listener.port} is already in use: another program, or another game server, listens on it`);
        expect(() => transport.listen(ANY_FREE_PORT, accept)).toThrow("already has a listener");
        const unused = await NodeWebSocketServerTransport.bind(ANY_FREE_PORT, {hostname: LOOPBACK});
        expect(() => unused.listen(OTHER_PORT, accept)).toThrow(`cannot listen on port ${OTHER_PORT}`);
        unused.close();
    });
});
