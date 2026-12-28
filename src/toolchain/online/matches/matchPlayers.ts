import {WEBSOCKET_NORMAL_CLOSURE_CODE} from "../../../engine/network";
import type {NetworkTransportConnection, NetworkTransportHandlers, WebSocketLike, WebSocketMessageEvent} from "../../../engine/network";
import type {MatchClock} from "./matchClock";

const KIB = 1024;
const MS_PER_SECOND = 1000;

export const MAX_PLAYER_MESSAGE_BYTES = 64 * KIB;
export const MAX_PLAYER_BYTES_PER_SECOND = 256 * KIB;
export const MAX_MATCH_BYTES_PER_SECOND = 2048 * KIB;
export const MAX_WAITING_BYTES = 256 * KIB;
export const MESSAGE_COST_BYTES = 256;
export const MATCH_ANSWER_TIMEOUT_MS = 10_000;

const BINARY_TYPE = "arraybuffer";
const LOOPBACK_ADDRESS = "ws://127.0.0.1";

export interface MatchSocket extends WebSocketLike {
    readonly bufferedAmount: number;
}

export type OpenMatchSocket = (port: number) => MatchSocket;

export interface MatchPlayerOptions {
    readonly browser: NetworkTransportConnection;
    readonly match: MatchSocket;
    readonly clock: MatchClock;
    readonly left: () => void;
}

export function openLoopbackSocket(port: number): MatchSocket {
    return new WebSocket(`${LOOPBACK_ADDRESS}:${port}`);
}

class ByteAllowance {
    private leftBytes: number;
    private filledMs: number;

    public constructor(private readonly bytesPerSecond: number, private readonly now: () => number) {
        this.leftBytes = bytesPerSecond;
        this.filledMs = now();
    }

    public takes(messageBytes: number): boolean {
        const nowMs = this.now(), addedBytes = (nowMs - this.filledMs) * this.bytesPerSecond / MS_PER_SECOND;
        this.leftBytes = Math.min(this.bytesPerSecond, this.leftBytes + addedBytes) - messageBytes - MESSAGE_COST_BYTES;
        this.filledMs = nowMs;
        return this.leftBytes >= 0;
    }
}

export class MatchPlayer implements NetworkTransportHandlers {
    private readonly playerAllowance: ByteAllowance;
    private readonly matchAllowance: ByteAllowance;
    private readonly waiting: Uint8Array<ArrayBuffer>[] = [];
    private readonly cancelAnswerDeadline: () => void;
    private waitingBytes = 0;
    private isOpen = false;
    private hasLeft = false;

    public constructor(private readonly options: MatchPlayerOptions) {
        const {match, clock} = options;
        this.playerAllowance = new ByteAllowance(MAX_PLAYER_BYTES_PER_SECOND, clock.now);
        this.matchAllowance = new ByteAllowance(MAX_MATCH_BYTES_PER_SECOND, clock.now);
        this.cancelAnswerDeadline = clock.after(MATCH_ANSWER_TIMEOUT_MS, () => this.end());
        match.binaryType = BINARY_TYPE;
        match.onopen = () => this.matchOpened();
        match.onmessage = event => this.matchSent(event);
        match.onclose = () => this.end();
        match.onerror = () => this.end();
    }

    public opened(): void {
    }

    public received(message: Uint8Array): void {
        if (this.hasLeft) return;
        if (message.length > MAX_PLAYER_MESSAGE_BYTES || !this.playerAllowance.takes(message.length)) this.end();
        else if (this.isOpen) this.sendToMatch(message as Uint8Array<ArrayBuffer>);
        else this.keepWaiting(message as Uint8Array<ArrayBuffer>);
    }

    public closed(): void {
        if (this.hasLeft) return;
        this.hasLeft = true;
        this.waiting.length = 0;
        this.cancelAnswerDeadline();
        this.options.match.close(WEBSOCKET_NORMAL_CLOSURE_CODE);
        this.options.left();
    }

    public end(): void {
        if (this.hasLeft) return;
        this.options.browser.close();
        this.closed();
    }

    private matchOpened(): void {
        if (this.hasLeft) {
            this.options.match.close(WEBSOCKET_NORMAL_CLOSURE_CODE);
            return;
        }
        this.isOpen = true;
        this.cancelAnswerDeadline();
        for (const message of this.waiting.splice(0)) this.sendToMatch(message);
    }

    private matchSent({data}: WebSocketMessageEvent): void {
        if (this.hasLeft) return;
        if (data instanceof ArrayBuffer && this.matchAllowance.takes(data.byteLength)) this.options.browser.send(new Uint8Array(data));
        else this.end();
    }

    private keepWaiting(message: Uint8Array<ArrayBuffer>): void {
        this.waitingBytes += message.length;
        if (this.waitingBytes > MAX_WAITING_BYTES) this.end();
        else this.waiting.push(message);
    }

    private sendToMatch(message: Uint8Array<ArrayBuffer>): void {
        if (this.hasLeft) return;
        this.options.match.send(message);
        if (this.options.match.bufferedAmount > MAX_WAITING_BYTES) this.end();
    }
}
