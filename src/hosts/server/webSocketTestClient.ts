import type * as Net from "net";
import type {NetworkCloseReason, NetworkTransportAcceptor, NetworkTransportConnection} from "../../engine/network";
import {webSocketFrame, WebSocketOpcode} from "./webSocketFrames";

const net = require("net") as typeof Net;

const LOOPBACK = "127.0.0.1";
const MASK_KEY = [0x12, 0x34, 0x56, 0x78];
const MASK_BIT = 0x80;
const NOT_FINAL = 0x7F;
const SECOND_BYTE = 1;
const CLOSE_CODE_BYTES = 2;
const BYTE_VALUES = 256;
const WAIT_TIMEOUT_MS = 5_000;
const POLL_MS = 2;
const PROTOCOL_KEY = "dGhlIHNhbXBsZSBub25jZQ==";

export const PROTOCOL_ACCEPT = "s3pPLMBiTxaQ9kYGzzhZRbK+xOo=";
export const HEADERS_END = "\r\n\r\n";

export function patterned(length: number): Uint8Array {
    return Uint8Array.from({length}, (_, index) => index % BYTE_VALUES);
}

export function bytesOf(...values: number[]): Uint8Array {
    return Uint8Array.from(values);
}

export function joined(...parts: readonly Uint8Array[]): Uint8Array {
    return new Uint8Array(Buffer.concat(parts));
}

export function clientFrame(opcode: WebSocketOpcode, payload: Uint8Array): Uint8Array {
    const unmasked = webSocketFrame(opcode, payload);
    const headerBytes = unmasked.length - payload.length;
    const masked = payload.map((value, index) => value ^ MASK_KEY[index % MASK_KEY.length]);
    const frame = joined(unmasked.subarray(0, headerBytes), bytesOf(...MASK_KEY), masked);
    frame[SECOND_BYTE] |= MASK_BIT;
    return frame;
}

export function unfinished(frame: Uint8Array): Uint8Array {
    frame[0] &= NOT_FINAL;
    return frame;
}

export function closePayload(code: number, reason: string): Uint8Array {
    const header = new Uint8Array(CLOSE_CODE_BYTES);
    new DataView(header.buffer).setUint16(0, code);
    return joined(header, new TextEncoder().encode(reason));
}

export interface Accepted {
    readonly connection: NetworkTransportConnection;
    readonly received: number[][];
    readonly closes: (readonly [NetworkCloseReason, string])[];
    opened: boolean;
}

const sleep = (ms: number): Promise<void> => new Promise(done => setTimeout(done, ms));

export async function waitUntil(condition: () => boolean): Promise<boolean> {
    const deadline = performance.now() + WAIT_TIMEOUT_MS;
    while (!condition()) {
        if (performance.now() > deadline) return false;
        await sleep(POLL_MS);
    }
    return true;
}

export function acceptorInto(accepted: Accepted[]): NetworkTransportAcceptor {
    return connection => {
        const each: Accepted = {connection, received: [], closes: [], opened: false};
        accepted.push(each);
        return {
            opened: () => void (each.opened = true),
            received: message => void each.received.push([...message]),
            closed: (reason, detail) => void each.closes.push([reason, detail]),
        };
    };
}

export interface RawClient {
    readonly socket: Net.Socket;
    readonly bytes: () => Uint8Array;
    readonly text: () => string;
    readonly ended: () => boolean;
    readonly closed: () => boolean;
}

export function rawClient(port: number, sent: string | Uint8Array): RawClient {
    const chunks: Uint8Array[] = [];
    let ended = false, closed = false;
    const socket = net.connect({port, host: LOOPBACK, allowHalfOpen: true}, () => socket.write(sent));
    socket.on("data", chunk => chunks.push(chunk));
    socket.on("error", () => undefined);
    socket.on("close", () => closed = true);
    socket.on("end", () => ended = true);
    const bytes = (): Uint8Array => new Uint8Array(Buffer.concat(chunks));
    return {socket, bytes, text: () => Buffer.from(bytes()).toString("latin1"), ended: () => ended, closed: () => closed};
}

export function upgradeText(changed: Readonly<Record<string, string>> = {}, path: string = "/"): string {
    const headers = {Host: LOOPBACK, Upgrade: "websocket", Connection: "Upgrade", "Sec-WebSocket-Key": PROTOCOL_KEY, "Sec-WebSocket-Version": "13", ...changed};
    return `GET ${path} HTTP/1.1\r\n${Object.entries(headers).map(([name, value]) => `${name}: ${value}`).join("\r\n")}${HEADERS_END}`;
}

export interface UpgradedClient {
    readonly client: RawClient;
    readonly server: Accepted;
    frames(): number[];
}

export async function upgradedClient(port: number, accepted: readonly Accepted[], firstFrames: Uint8Array = bytesOf(), path: string = "/"): Promise<UpgradedClient> {
    const before = accepted.length;
    const client = rawClient(port, joined(new TextEncoder().encode(upgradeText({}, path)), firstFrames));
    if (!await waitUntil(() => client.text().includes(HEADERS_END) && accepted.length > before)) throw new Error(`the server did not accept the WebSocket: ${client.text()}`);
    const headerBytes = client.text().indexOf(HEADERS_END) + HEADERS_END.length;
    return {client, server: accepted[before], frames: () => [...client.bytes().subarray(headerBytes)]};
}
