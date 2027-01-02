import {forwardedForHeaders} from "../../../hosts/server";
import {ReceiveAllowance, WEBSOCKET_NORMAL_CLOSURE_CODE} from "../../../engine/network";
import type {NetworkTransportConnection, NetworkTransportHandlers, ReceiveLimits, WebSocketLike, WebSocketMessageEvent} from "../../../engine/network";
import type {MatchClock} from "./matchClock";

const KIB = 1024;

export const MAX_PLAYER_MESSAGE_BYTES = 64 * KIB;
export const PLAYER_LIMITS: ReceiveLimits = {bytesPerSecond: 256 * KIB, messagesPerSecond: 1000};
export const MATCH_LIMITS: ReceiveLimits = {bytesPerSecond: 2048 * KIB, messagesPerSecond: 4000};
export const MAX_WAITING_BYTES = 256 * KIB;
export const MATCH_ANSWER_TIMEOUT_MS = 10_000;
export const WEBSOCKET_ABNORMAL_CLOSURE_CODE = 1006;

const BINARY_TYPE = "arraybuffer";
const LOOPBACK_ADDRESS = "ws://127.0.0.1";

export interface MatchSocket extends WebSocketLike {
    readonly bufferedAmount: number;
}

type SocketWithHeaders = new (url: string, options: {readonly headers: Readonly<Record<string, string>>}) => MatchSocket;

export type OpenMatchSocket = (port: number, clientOrNone: string | undefined) => MatchSocket;

export interface MatchPlayerOptions {
    readonly browser: NetworkTransportConnection;
    readonly match: MatchSocket;
    readonly clock: MatchClock;
    readonly dropped: () => void;
    readonly left: () => void;
}

export function openLoopbackSocket(port: number, clientOrNone: string | undefined): MatchSocket {
    return new (WebSocket as unknown as SocketWithHeaders)(`${LOOPBACK_ADDRESS}:${port}`, {headers: forwardedForHeaders(clientOrNone)});
}

export class MatchPlayer implements NetworkTransportHandlers {
    private readonly playerAllowance: ReceiveAllowance;
    private readonly matchAllowance: ReceiveAllowance;
    private readonly waiting: Uint8Array<ArrayBuffer>[] = [];
    private readonly cancelAnswerDeadline: () => void;
    private waitingBytes = 0;
    private isOpen = false;
    private hasLeft = false;

    public constructor(private readonly options: MatchPlayerOptions) {
        const {match, clock} = options;
        this.playerAllowance = new ReceiveAllowance(PLAYER_LIMITS, clock.now);
        this.matchAllowance = new ReceiveAllowance(MATCH_LIMITS, clock.now);
        this.cancelAnswerDeadline = clock.after(MATCH_ANSWER_TIMEOUT_MS, () => this.end());
        match.binaryType = BINARY_TYPE;
        match.onopen = () => this.matchOpened();
        match.onmessage = event => this.matchSent(event);
        match.onclose = ({code}) => this.matchClosed(code);
        match.onerror = () => this.matchDropped();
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

    private matchClosed(code: number): void {
        if (code === WEBSOCKET_ABNORMAL_CLOSURE_CODE) this.matchDropped();
        else this.end();
    }

    private matchDropped(): void {
        if (this.hasLeft) return;
        this.options.dropped();
        this.end();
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
