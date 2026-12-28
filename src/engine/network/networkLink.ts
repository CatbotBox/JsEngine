import {NetworkCloseReason} from "./networkCloseReason";
import type {NetworkClientTransport, NetworkTransportConnection, NetworkTransportHandlers} from "./networkTransport";
import {ReceiveAllowance} from "./receiveAllowance";
import type {ReceiveLimits} from "./receiveAllowance";

export const NetworkLinkState = {
    Connecting: "connecting",
    Open: "open",
    Closed: "closed",
} as const;

export type NetworkLinkState = typeof NetworkLinkState[keyof typeof NetworkLinkState];

export interface NetworkLinkSettings {
    readonly maxMessageBytes: number;
    readonly pingIntervalMs: number;
    readonly timeoutMs: number;
}

const DEFAULT_MAX_MESSAGE_BYTES_256_KIB = 262144;
const DEFAULT_PING_INTERVAL_MS = 1000;
const DEFAULT_TIMEOUT_MS = 10000;

export const DEFAULT_NETWORK_LINK_SETTINGS: NetworkLinkSettings = {
    maxMessageBytes: DEFAULT_MAX_MESSAGE_BYTES_256_KIB,
    pingIntervalMs: DEFAULT_PING_INTERVAL_MS,
    timeoutMs: DEFAULT_TIMEOUT_MS,
};

const DATA_FRAME_KIND = 0;
const PING_FRAME_KIND = 1;
const PONG_FRAME_KIND = 2;
const FRAME_KIND_OFFSET = 0;
const FRAME_BODY_OFFSET = 1;
const FRAME_KIND_BYTES = 1;
const TIMESTAMP_BYTES = 8;
const TIMESTAMP_FRAME_BYTES = 9;
const SCRATCH_TIMESTAMP_OFFSET = 0;
const LITTLE_ENDIAN = true;
const LOCAL_CLOSE_DETAIL = "closed by this side";

export class NetworkLink implements NetworkTransportHandlers {
    private _state: NetworkLinkState = NetworkLinkState.Connecting;
    private _closeReason: NetworkCloseReason | undefined;
    private _closeDetail = "";
    private _roundTripMs = Number.NaN;
    private _sentPayloadBytes = 0;
    private _receivedPayloadBytes = 0;
    private connection: NetworkTransportConnection | undefined;
    private started = false;
    private lastReceivedMs = 0;
    private lastPingSentMs = Number.NEGATIVE_INFINITY;
    private readonly incoming: Uint8Array[] = [];
    private nextIncomingIndex = 0;
    private readonly allowanceOrNone: ReceiveAllowance | undefined;
    private readonly timestampBytes = new Uint8Array(TIMESTAMP_BYTES);
    private readonly timestampView = new DataView(this.timestampBytes.buffer);

    public constructor(
        private readonly nowMs: () => number,
        private readonly settings: NetworkLinkSettings = DEFAULT_NETWORK_LINK_SETTINGS,
        limitsOrNone?: ReceiveLimits,
    ) {
        this.allowanceOrNone = limitsOrNone === undefined ? undefined : new ReceiveAllowance(limitsOrNone, nowMs, settings.maxMessageBytes);
    }

    public get state(): NetworkLinkState {
        return this._state;
    }

    public get closeReason(): NetworkCloseReason | undefined {
        return this._closeReason;
    }

    public get closeDetail(): string {
        return this._closeDetail;
    }

    public get roundTripMs(): number {
        return this._roundTripMs;
    }

    public get maxPayloadBytes(): number {
        return this.settings.maxMessageBytes - FRAME_KIND_BYTES;
    }

    public get sentPayloadBytes(): number {
        return this._sentPayloadBytes;
    }

    public get receivedPayloadBytes(): number {
        return this._receivedPayloadBytes;
    }

    public connect(transport: NetworkClientTransport, url: string): void {
        this.start();
        const connection = transport.connect(url, this);
        if (this._state === NetworkLinkState.Closed) connection.close();
        else this.connection = connection;
    }

    public accept(connection: NetworkTransportConnection): void {
        this.start();
        this.connection = connection;
    }

    public send(payload: Uint8Array): void {
        if (this._state !== NetworkLinkState.Open) throw new Error(`cannot send on a network link that is ${this._state}`);
        const frameBytes = FRAME_KIND_BYTES + payload.length;
        if (frameBytes > this.settings.maxMessageBytes) {
            throw new Error(`a ${payload.length}-byte payload makes a ${frameBytes}-byte frame, above the ${this.settings.maxMessageBytes}-byte message cap`);
        }
        const frame = new Uint8Array(frameBytes);
        frame[FRAME_KIND_OFFSET] = DATA_FRAME_KIND;
        frame.set(payload, FRAME_BODY_OFFSET);
        this.connection!.send(frame);
        this._sentPayloadBytes += payload.length;
    }

    public receive(): Uint8Array | undefined {
        if (this.nextIncomingIndex === this.incoming.length) return undefined;
        const payload = this.incoming[this.nextIncomingIndex++];
        if (this.nextIncomingIndex === this.incoming.length) {
            this.incoming.length = 0;
            this.nextIncomingIndex = 0;
        }
        return payload;
    }

    public update(): void {
        if (this._state === NetworkLinkState.Closed) return;
        const now = this.nowMs();
        const silentMs = now - this.lastReceivedMs;
        if (silentMs > this.settings.timeoutMs) {
            this.closeWith(NetworkCloseReason.TimedOut, `nothing received for ${Math.round(silentMs)} ms, above the ${this.settings.timeoutMs} ms timeout`);
            return;
        }
        if (this._state === NetworkLinkState.Open && now - this.lastPingSentMs >= this.settings.pingIntervalMs) {
            this.lastPingSentMs = now;
            this.connection!.send(this.timestampFrame(PING_FRAME_KIND, now));
        }
    }

    public close(): void {
        this.closeWith(NetworkCloseReason.ClosedLocally, LOCAL_CLOSE_DETAIL);
    }

    public closeWith(reason: NetworkCloseReason, detail: string): void {
        if (this._state === NetworkLinkState.Closed) return;
        this.markClosed(reason, detail);
        this.connection?.close();
    }

    public opened(): void {
        if (this._state !== NetworkLinkState.Connecting) return;
        this._state = NetworkLinkState.Open;
        this.lastReceivedMs = this.nowMs();
    }

    public received(frame: Uint8Array): void {
        if (this._state === NetworkLinkState.Closed) return;
        this.lastReceivedMs = this.nowMs();
        if (frame.length > this.settings.maxMessageBytes) {
            this.closeWith(NetworkCloseReason.MessageTooLarge, `received a ${frame.length}-byte frame, above the ${this.settings.maxMessageBytes}-byte message cap`);
            return;
        }
        const allowance = this.allowanceOrNone;
        if (allowance !== undefined && !allowance.takes(frame.length)) {
            this.closeWith(NetworkCloseReason.TooManyMessages, `received more than ${allowance.exceededText} a second`);
            return;
        }
        if (frame.length === 0) {
            this.closeWith(NetworkCloseReason.MalformedMessage, "received an empty frame");
            return;
        }
        const kind = frame[FRAME_KIND_OFFSET];
        if (kind === DATA_FRAME_KIND) {
            this.incoming.push(frame.subarray(FRAME_BODY_OFFSET));
            this._receivedPayloadBytes += frame.length - FRAME_KIND_BYTES;
            return;
        }
        if (kind !== PING_FRAME_KIND && kind !== PONG_FRAME_KIND) {
            this.closeWith(NetworkCloseReason.MalformedMessage, `received a frame of unknown kind ${kind}`);
            return;
        }
        if (frame.length !== TIMESTAMP_FRAME_BYTES) {
            const kindName = kind === PING_FRAME_KIND ? "ping" : "pong";
            this.closeWith(NetworkCloseReason.MalformedMessage, `received a ${frame.length}-byte ${kindName} frame, expected ${TIMESTAMP_FRAME_BYTES} bytes`);
            return;
        }
        this.timestampBytes.set(frame.subarray(FRAME_BODY_OFFSET));
        const echoedMs = this.timestampView.getFloat64(SCRATCH_TIMESTAMP_OFFSET, LITTLE_ENDIAN);
        if (kind === PONG_FRAME_KIND) this._roundTripMs = this.lastReceivedMs - echoedMs;
        else if (this._state === NetworkLinkState.Open) this.connection!.send(this.timestampFrame(PONG_FRAME_KIND, echoedMs));
    }

    public closed(reason: NetworkCloseReason, detail: string): void {
        if (this._state === NetworkLinkState.Closed) return;
        this.markClosed(reason, detail);
    }

    private start(): void {
        if (this.started) throw new Error("a network link connects or accepts only once");
        this.started = true;
        this.lastReceivedMs = this.nowMs();
    }

    private timestampFrame(kind: number, timestampMs: number): Uint8Array {
        const frame = new Uint8Array(TIMESTAMP_FRAME_BYTES);
        frame[FRAME_KIND_OFFSET] = kind;
        this.timestampView.setFloat64(SCRATCH_TIMESTAMP_OFFSET, timestampMs, LITTLE_ENDIAN);
        frame.set(this.timestampBytes, FRAME_BODY_OFFSET);
        return frame;
    }

    private markClosed(reason: NetworkCloseReason, detail: string): void {
        this._state = NetworkLinkState.Closed;
        this._closeReason = reason;
        this._closeDetail = detail;
    }
}
