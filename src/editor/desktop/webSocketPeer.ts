import {createHash} from "crypto";
import type {IncomingHttpHeaders} from "http";
import type {Duplex} from "stream";

export interface WebSocketPeerHandlers {
    message(text: string): void;
    closed(reason: string): void;
}

export interface WebSocketPeer {
    start(head: Buffer): void;
    sendText(text: string): void;
    close(code: number, reason: string): void;
}

export const WEBSOCKET_NORMAL_CLOSURE = 1000;
export const WEBSOCKET_PROTOCOL_ERROR = 1002;
export const WEBSOCKET_UNSUPPORTED_DATA = 1003;
export const WEBSOCKET_MESSAGE_TOO_BIG = 1009;

const WEBSOCKET_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const SUPPORTED_VERSION = "13";
const UPGRADE_TOKEN = "websocket";
const ACCEPT_DIGEST = "sha1";
const ACCEPT_ENCODING = "base64";
const FIN_BIT = 0x80;
const RESERVED_BITS = 0x70;
const OPCODE_BITS = 0x0F;
const MASK_BIT = 0x80;
const SHORT_LENGTH_BITS = 0x7F;
const SIXTEEN_BIT_LENGTH = 126;
const SIXTY_FOUR_BIT_LENGTH = 127;
const SHORT_HEADER_BYTES = 2;
const SIXTEEN_BIT_LENGTH_BYTES = 2;
const SIXTY_FOUR_BIT_LENGTH_BYTES = 8;
const HIGH_WORD_BYTES = 4;
const MASK_KEY_BYTES = 4;
const MASK_INDEX_BITS = 3;
const LARGEST_SHORT_LENGTH = 125;
const LARGEST_SIXTEEN_BIT_LENGTH = 0xFFFF;
const CLOSE_CODE_BYTES = 2;
const LARGEST_CLOSE_REASON_BYTES = LARGEST_SHORT_LENGTH - CLOSE_CODE_BYTES;
const OPCODE_CONTINUATION = 0x0;
const OPCODE_TEXT = 0x1;
const OPCODE_BINARY = 0x2;
const OPCODE_CLOSE = 0x8;
const OPCODE_PING = 0x9;
const OPCODE_PONG = 0xA;
const CONTROL_OPCODE_BIT = 0x8;
const NO_PAYLOAD = Buffer.alloc(0);
const TEXT_ENCODING = "utf8";
const PLAIN_TEXT = "text/plain; charset=utf-8";
const PEER_CLOSED = "the editor closed the collaboration session";
const CONNECTION_LOST = "the connection to the editor was lost";
const MESSAGE_TOO_LARGE = "message too large";
const HTTP_BAD_REQUEST = 400;
const HTTP_UPGRADE_REQUIRED = 426;
const UNKNOWN_REASON_PHRASE = "Error";
const HTTP_REASON_PHRASES: Readonly<Record<number, string>> = {
    400: "Bad Request",
    401: "Unauthorized",
    403: "Forbidden",
    404: "Not Found",
    426: "Upgrade Required",
    500: "Internal Server Error",
};

function headerText(headers: IncomingHttpHeaders, name: string): string {
    const value = headers[name];
    return (Array.isArray(value) ? value.join(",") : value ?? "").trim();
}

export function webSocketAcceptKey(key: string): string {
    return createHash(ACCEPT_DIGEST).update(key + WEBSOCKET_GUID).digest(ACCEPT_ENCODING);
}

export function refuseUpgrade(socket: Duplex, status: number, body: string, contentType: string): void {
    const bytes = Buffer.from(body, TEXT_ENCODING);
    const reason = HTTP_REASON_PHRASES[status] ?? UNKNOWN_REASON_PHRASE;
    socket.end(`HTTP/1.1 ${status} ${reason}\r\nContent-Type: ${contentType}\r\nContent-Length: ${bytes.length}\r\nConnection: close\r\n\r\n${body}`);
}

function frameHeader(firstByte: number, length: number): Buffer {
    if (length <= LARGEST_SHORT_LENGTH) return Buffer.from([firstByte, length]);
    if (length <= LARGEST_SIXTEEN_BIT_LENGTH) {
        const header = Buffer.alloc(SHORT_HEADER_BYTES + SIXTEEN_BIT_LENGTH_BYTES);
        header[0] = firstByte;
        header[1] = SIXTEEN_BIT_LENGTH;
        header.writeUInt16BE(length, SHORT_HEADER_BYTES);
        return header;
    }
    const header = Buffer.alloc(SHORT_HEADER_BYTES + SIXTY_FOUR_BIT_LENGTH_BYTES);
    header[0] = firstByte;
    header[1] = SIXTY_FOUR_BIT_LENGTH;
    header.writeUInt32BE(0, SHORT_HEADER_BYTES);
    header.writeUInt32BE(length, SHORT_HEADER_BYTES + HIGH_WORD_BYTES);
    return header;
}

class NodeWebSocketPeer implements WebSocketPeer {
    private buffered: Buffer = NO_PAYLOAD;
    private fragments: Buffer[] = [];
    private fragmentBytes = 0;
    private fragmentOpcode: number | undefined;
    private finished = false;

    public constructor(private readonly socket: Duplex, private readonly handlers: WebSocketPeerHandlers, private readonly maxMessageBytes: number) {
        socket.on("data", (chunk: Buffer) => this.receive(chunk));
        socket.on("close", () => this.finish(CONNECTION_LOST));
        socket.on("error", () => this.finish(CONNECTION_LOST));
    }

    public start(head: Buffer): void {
        if (head.length > 0) this.receive(head);
    }

    public sendText(text: string): void {
        this.write(FIN_BIT | OPCODE_TEXT, Buffer.from(text, TEXT_ENCODING));
    }

    public close(code: number, reason: string): void {
        if (this.finished) return;
        const reasonBytes = Buffer.from(reason, TEXT_ENCODING).subarray(0, LARGEST_CLOSE_REASON_BYTES);
        const payload = Buffer.alloc(CLOSE_CODE_BYTES + reasonBytes.length);
        payload.writeUInt16BE(code, 0);
        reasonBytes.copy(payload, CLOSE_CODE_BYTES);
        this.write(FIN_BIT | OPCODE_CLOSE, payload);
        this.socket.end();
        this.finish(reason);
    }

    private write(firstByte: number, payload: Buffer): void {
        if (this.finished || !this.socket.writable) return;
        this.socket.write(Buffer.concat([frameHeader(firstByte, payload.length), payload]));
    }

    private finish(reason: string): void {
        if (this.finished) return;
        this.finished = true;
        this.buffered = NO_PAYLOAD;
        this.fragments = [];
        this.handlers.closed(reason);
    }

    private receive(chunk: Buffer): void {
        if (this.finished) return;
        this.buffered = this.buffered.length === 0 ? chunk : Buffer.concat([this.buffered, chunk]);
        let more = true;
        while (more && !this.finished) more = this.readFrame();
    }

    private readFrame(): boolean {
        const buffered = this.buffered;
        if (buffered.length < SHORT_HEADER_BYTES) return false;
        const first = buffered[0], second = buffered[1];
        if ((first & RESERVED_BITS) !== 0) return this.failed(WEBSOCKET_PROTOCOL_ERROR, "reserved bits are set");
        if ((second & MASK_BIT) === 0) return this.failed(WEBSOCKET_PROTOCOL_ERROR, "frames from editors must be masked");
        let length = second & SHORT_LENGTH_BITS;
        let offset = SHORT_HEADER_BYTES;
        if (length === SIXTEEN_BIT_LENGTH) {
            if (buffered.length < offset + SIXTEEN_BIT_LENGTH_BYTES) return false;
            length = buffered.readUInt16BE(offset);
            offset += SIXTEEN_BIT_LENGTH_BYTES;
        } else if (length === SIXTY_FOUR_BIT_LENGTH) {
            if (buffered.length < offset + SIXTY_FOUR_BIT_LENGTH_BYTES) return false;
            if (buffered.readUInt32BE(offset) !== 0) return this.failed(WEBSOCKET_MESSAGE_TOO_BIG, MESSAGE_TOO_LARGE);
            length = buffered.readUInt32BE(offset + HIGH_WORD_BYTES);
            offset += SIXTY_FOUR_BIT_LENGTH_BYTES;
        }
        if (length > this.maxMessageBytes) return this.failed(WEBSOCKET_MESSAGE_TOO_BIG, MESSAGE_TOO_LARGE);
        if (buffered.length < offset + MASK_KEY_BYTES + length) return false;
        const mask = buffered.subarray(offset, offset + MASK_KEY_BYTES);
        offset += MASK_KEY_BYTES;
        const payload = Buffer.alloc(length);
        for (let index = 0; index < length; index++) payload[index] = buffered[offset + index] ^ mask[index & MASK_INDEX_BITS];
        this.buffered = buffered.subarray(offset + length);
        this.frame((first & FIN_BIT) !== 0, first & OPCODE_BITS, payload);
        return true;
    }

    private failed(code: number, reason: string): false {
        this.close(code, reason);
        return false;
    }

    private frame(final: boolean, opcode: number, payload: Buffer): void {
        if ((opcode & CONTROL_OPCODE_BIT) !== 0 && (!final || payload.length > LARGEST_SHORT_LENGTH)) {
            this.failed(WEBSOCKET_PROTOCOL_ERROR, "control frames must be short and unfragmented");
            return;
        }
        switch (opcode) {
            case OPCODE_CLOSE:
                this.close(payload.length >= CLOSE_CODE_BYTES ? payload.readUInt16BE(0) : WEBSOCKET_NORMAL_CLOSURE, PEER_CLOSED);
                return;
            case OPCODE_PING:
                this.write(FIN_BIT | OPCODE_PONG, payload);
                return;
            case OPCODE_PONG:
                return;
            case OPCODE_TEXT:
            case OPCODE_BINARY:
                if (this.fragmentOpcode !== undefined) {
                    this.failed(WEBSOCKET_PROTOCOL_ERROR, "a new message started inside a fragmented one");
                    return;
                }
                if (final) this.deliver(opcode, payload);
                else this.startFragments(opcode, payload);
                return;
            case OPCODE_CONTINUATION:
                this.continueFragments(final, payload);
                return;
            default:
                this.failed(WEBSOCKET_PROTOCOL_ERROR, `unknown opcode ${opcode}`);
        }
    }

    private startFragments(opcode: number, payload: Buffer): void {
        this.fragmentOpcode = opcode;
        this.fragments = [payload];
        this.fragmentBytes = payload.length;
    }

    private continueFragments(final: boolean, payload: Buffer): void {
        const opcode = this.fragmentOpcode;
        if (opcode === undefined) {
            this.failed(WEBSOCKET_PROTOCOL_ERROR, "a continuation frame arrived outside a message");
            return;
        }
        this.fragmentBytes += payload.length;
        if (this.fragmentBytes > this.maxMessageBytes) {
            this.failed(WEBSOCKET_MESSAGE_TOO_BIG, MESSAGE_TOO_LARGE);
            return;
        }
        this.fragments.push(payload);
        if (!final) return;
        const message = Buffer.concat(this.fragments);
        this.fragmentOpcode = undefined;
        this.fragments = [];
        this.fragmentBytes = 0;
        this.deliver(opcode, message);
    }

    private deliver(opcode: number, payload: Buffer): void {
        if (opcode !== OPCODE_TEXT) {
            this.failed(WEBSOCKET_UNSUPPORTED_DATA, "the collaboration session speaks text frames only");
            return;
        }
        this.handlers.message(payload.toString(TEXT_ENCODING));
    }
}

export function acceptWebSocket(headers: IncomingHttpHeaders, socket: Duplex, handlers: WebSocketPeerHandlers, maxMessageBytes: number): WebSocketPeer | undefined {
    const upgrade = headerText(headers, "upgrade").toLowerCase();
    const key = headerText(headers, "sec-websocket-key");
    if (upgrade !== UPGRADE_TOKEN || key.length === 0) {
        refuseUpgrade(socket, HTTP_BAD_REQUEST, "expected a WebSocket upgrade", PLAIN_TEXT);
        return undefined;
    }
    if (headerText(headers, "sec-websocket-version") !== SUPPORTED_VERSION) {
        refuseUpgrade(socket, HTTP_UPGRADE_REQUIRED, `WebSocket version ${SUPPORTED_VERSION} only`, PLAIN_TEXT);
        return undefined;
    }
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${webSocketAcceptKey(key)}\r\n\r\n`);
    return new NodeWebSocketPeer(socket, handlers, maxMessageBytes);
}
