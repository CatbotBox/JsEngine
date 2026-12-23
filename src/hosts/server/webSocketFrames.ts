import {WEBSOCKET_MESSAGE_TOO_BIG_CODE, WEBSOCKET_NORMAL_CLOSURE_CODE} from "../../engine/network";

export const WEBSOCKET_PROTOCOL_ERROR_CODE = 1002;
export const WEBSOCKET_UNSUPPORTED_DATA_CODE = 1003;

export const WebSocketOpcode = {
    Continuation: 0x0,
    Text: 0x1,
    Binary: 0x2,
    Close: 0x8,
    Ping: 0x9,
    Pong: 0xA,
} as const;

export type WebSocketOpcode = typeof WebSocketOpcode[keyof typeof WebSocketOpcode];

export interface WebSocketFrameHandlers {
    message(bytes: Uint8Array): void;
    ping(payload: Uint8Array): void;
    peerClosed(code: number, reason: string): void;
    refused(code: number, detail: string): void;
}

const FIN_BIT = 0x80;
const RESERVED_BITS = 0x70;
const OPCODE_BITS = 0x0F;
const CONTROL_OPCODE_BIT = 0x8;
const MASK_BIT = 0x80;
const SHORT_LENGTH_BITS = 0x7F;
const LARGEST_SHORT_LENGTH = 125;
const LARGEST_SIXTEEN_BIT_LENGTH = 0xFFFF;
const SIXTEEN_BIT_LENGTH = 126;
const SIXTY_FOUR_BIT_LENGTH = 127;
const SHORT_HEADER_BYTES = 2;
const SIXTEEN_BIT_LENGTH_BYTES = 2;
const SIXTY_FOUR_BIT_LENGTH_BYTES = 8;
const HIGH_WORD = 2 ** 32;
const HIGH_WORD_BYTES = 4;
const MASK_KEY_BYTES = 4;
const MASK_INDEX_BITS = 3;
const CLOSE_CODE_BYTES = 2;
const NO_CLOSE_REASON = "";
const NO_BYTES = new Uint8Array(0);
const QUEUE_GROWTH = 2;
const LARGEST_KEPT_QUEUE_BYTES = 65536;

interface FrameStart {
    readonly final: boolean;
    readonly opcode: number;
    readonly lengthCode: number;
}

interface FrameBody {
    readonly start: FrameStart;
    readonly length: number;
    readonly mask: Uint8Array;
}

class ByteQueue {
    private bytes = NO_BYTES;
    private start = 0;
    private end = 0;

    public get length(): number {
        return this.end - this.start;
    }

    public push(added: Uint8Array): void {
        if (this.bytes.length - this.end < added.length) this.makeRoomFor(added.length);
        this.bytes.set(added, this.end);
        this.end += added.length;
    }

    public take(count: number): Uint8Array {
        const taken = this.bytes.slice(this.start, this.start + count);
        this.start += count;
        if (this.length === 0) this.empty();
        return taken;
    }

    public clear(): void {
        this.bytes = NO_BYTES;
        this.start = 0;
        this.end = 0;
    }

    private empty(): void {
        if (this.bytes.length > LARGEST_KEPT_QUEUE_BYTES) this.bytes = NO_BYTES;
        this.start = 0;
        this.end = 0;
    }

    private makeRoomFor(addedBytes: number): void {
        const queued = this.bytes.subarray(this.start, this.end);
        const neededBytes = queued.length + addedBytes;
        const roomy = neededBytes <= this.bytes.length ? this.bytes : new Uint8Array(Math.max(neededBytes, this.bytes.length * QUEUE_GROWTH));
        roomy.set(queued);
        this.bytes = roomy;
        this.start = 0;
        this.end = queued.length;
    }
}

function viewOf(bytes: Uint8Array): DataView {
    return new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
}

function lengthFieldBytesOf(lengthCode: number): number {
    if (lengthCode === SIXTEEN_BIT_LENGTH) return SIXTEEN_BIT_LENGTH_BYTES;
    return lengthCode === SIXTY_FOUR_BIT_LENGTH ? SIXTY_FOUR_BIT_LENGTH_BYTES : 0;
}

function lengthOf(lengthCode: number, field: DataView): number {
    if (lengthCode === SIXTEEN_BIT_LENGTH) return field.getUint16(0);
    return lengthCode === SIXTY_FOUR_BIT_LENGTH ? field.getUint32(0) * HIGH_WORD + field.getUint32(HIGH_WORD_BYTES) : lengthCode;
}

function isControl(opcode: number): boolean {
    return (opcode & CONTROL_OPCODE_BIT) !== 0;
}

export function webSocketFrame(opcode: WebSocketOpcode, payload: Uint8Array): Uint8Array {
    const length = payload.length;
    const lengthCode = length <= LARGEST_SHORT_LENGTH ? length : length <= LARGEST_SIXTEEN_BIT_LENGTH ? SIXTEEN_BIT_LENGTH : SIXTY_FOUR_BIT_LENGTH;
    const headerBytes = SHORT_HEADER_BYTES + lengthFieldBytesOf(lengthCode);
    const frame = new Uint8Array(headerBytes + length);
    const view = viewOf(frame);
    frame[0] = FIN_BIT | opcode;
    frame[1] = lengthCode;
    if (lengthCode === SIXTEEN_BIT_LENGTH) view.setUint16(SHORT_HEADER_BYTES, length);
    else if (lengthCode === SIXTY_FOUR_BIT_LENGTH) view.setUint32(SHORT_HEADER_BYTES + HIGH_WORD_BYTES, length);
    frame.set(payload, headerBytes);
    return frame;
}

export function webSocketCloseFrame(code: number): Uint8Array {
    const payload = new Uint8Array(CLOSE_CODE_BYTES);
    viewOf(payload).setUint16(0, code);
    return webSocketFrame(WebSocketOpcode.Close, payload);
}

export class WebSocketFrameReader {
    private readonly received = new ByteQueue();
    private start: FrameStart | undefined;
    private body: FrameBody | undefined;
    private readonly fragments = new ByteQueue();
    private insideMessage = false;
    private stopped = false;

    public constructor(private readonly handlers: WebSocketFrameHandlers, private readonly maxMessageBytes: number) {
    }

    public read(chunk: Uint8Array): void {
        if (this.stopped) return;
        this.received.push(chunk);
        while (!this.stopped && this.advance());
    }

    public stop(): void {
        this.stopped = true;
        this.received.clear();
        this.fragments.clear();
    }

    private advance(): boolean {
        if (this.body !== undefined) return this.readPayload(this.body);
        return this.start === undefined ? this.readStart() : this.readLengthAndMask(this.start);
    }

    private readStart(): boolean {
        if (this.received.length < SHORT_HEADER_BYTES) return false;
        const [first, second] = this.received.take(SHORT_HEADER_BYTES);
        const start: FrameStart = {final: (first & FIN_BIT) !== 0, opcode: first & OPCODE_BITS, lengthCode: second & SHORT_LENGTH_BITS};
        if ((first & RESERVED_BITS) !== 0) return this.refuse("reserved bits are set");
        if ((second & MASK_BIT) === 0) return this.refuse("frames from clients must be masked");
        if (isControl(start.opcode) && (!start.final || start.lengthCode > LARGEST_SHORT_LENGTH)) return this.refuse("control frames must be short and unfragmented");
        const problem = this.orderProblemOf(start.opcode);
        if (problem !== undefined) return this.refuse(problem);
        if (start.opcode === WebSocketOpcode.Text) return this.refuse("received a text message, expected binary", WEBSOCKET_UNSUPPORTED_DATA_CODE);
        this.start = start;
        return true;
    }

    private orderProblemOf(opcode: number): string | undefined {
        switch (opcode) {
            case WebSocketOpcode.Text:
            case WebSocketOpcode.Binary:
                return this.insideMessage ? "a new message started inside a fragmented one" : undefined;
            case WebSocketOpcode.Continuation:
                return this.insideMessage ? undefined : "a continuation frame arrived outside a message";
            case WebSocketOpcode.Close:
            case WebSocketOpcode.Ping:
            case WebSocketOpcode.Pong:
                return undefined;
            default:
                return `unknown opcode ${opcode}`;
        }
    }

    private readLengthAndMask(start: FrameStart): boolean {
        const lengthFieldBytes = lengthFieldBytesOf(start.lengthCode);
        if (this.received.length < lengthFieldBytes + MASK_KEY_BYTES) return false;
        const length = lengthOf(start.lengthCode, viewOf(this.received.take(lengthFieldBytes)));
        const messageBytes = isControl(start.opcode) ? length : this.fragments.length + length;
        if (messageBytes > this.maxMessageBytes) {
            return this.refuse(`received a message of ${messageBytes} bytes or more, above the ${this.maxMessageBytes}-byte cap`, WEBSOCKET_MESSAGE_TOO_BIG_CODE);
        }
        this.body = {start, length, mask: this.received.take(MASK_KEY_BYTES)};
        return true;
    }

    private readPayload({start, length, mask}: FrameBody): boolean {
        if (this.received.length < length) return false;
        const payload = this.received.take(length);
        for (let index = 0; index < length; index++) payload[index] ^= mask[index & MASK_INDEX_BITS];
        this.start = undefined;
        this.body = undefined;
        switch (start.opcode) {
            case WebSocketOpcode.Close:
                this.readClose(payload);
                return true;
            case WebSocketOpcode.Ping:
                this.handlers.ping(payload);
                return true;
            case WebSocketOpcode.Pong:
                return true;
            default:
                this.readMessagePart(start.final, payload);
                return true;
        }
    }

    private readClose(payload: Uint8Array): void {
        if (payload.length > 0 && payload.length < CLOSE_CODE_BYTES) {
            this.refuse("a close frame holds no whole code");
            return;
        }
        this.stop();
        if (payload.length === 0) this.handlers.peerClosed(WEBSOCKET_NORMAL_CLOSURE_CODE, NO_CLOSE_REASON);
        else this.handlers.peerClosed(viewOf(payload).getUint16(0), new TextDecoder().decode(payload.subarray(CLOSE_CODE_BYTES)));
    }

    private readMessagePart(final: boolean, payload: Uint8Array): void {
        if (final && !this.insideMessage) {
            this.handlers.message(payload);
            return;
        }
        this.fragments.push(payload);
        this.insideMessage = !final;
        if (final) this.handlers.message(this.fragments.take(this.fragments.length));
    }

    private refuse(detail: string, code: number = WEBSOCKET_PROTOCOL_ERROR_CODE): false {
        this.stop();
        this.handlers.refused(code, detail);
        return false;
    }
}
