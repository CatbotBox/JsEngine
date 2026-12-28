import {BYTES_PER_KB, MS_PER_SECOND} from "../math/units";

export interface ReceiveLimits {
    readonly bytesPerSecond: number;
    readonly messagesPerSecond: number;
}

const DEFAULT_CLIENT_KB_PER_SECOND = 256;
const DEFAULT_CLIENT_MESSAGES_PER_SECOND = 1000;
const NO_BYTES = 0;

export const DEFAULT_CLIENT_RECEIVE_LIMITS: ReceiveLimits = {
    bytesPerSecond: DEFAULT_CLIENT_KB_PER_SECOND * BYTES_PER_KB,
    messagesPerSecond: DEFAULT_CLIENT_MESSAGES_PER_SECOND,
};

export class ReceiveAllowance {
    private readonly heldBytes: number;
    private leftBytes: number;
    private leftMessages: number;
    private filledMs: number;

    public constructor(private readonly limits: ReceiveLimits, private readonly nowMs: () => number, largestMessageBytes: number = NO_BYTES) {
        this.heldBytes = Math.max(limits.bytesPerSecond, largestMessageBytes);
        this.leftBytes = this.heldBytes;
        this.leftMessages = limits.messagesPerSecond;
        this.filledMs = nowMs();
    }

    public get exceededText(): string {
        return this.leftMessages < 0 ? `${this.limits.messagesPerSecond} messages` : `${this.limits.bytesPerSecond} bytes`;
    }

    public takes(messageBytes: number): boolean {
        this.fill();
        this.leftBytes -= messageBytes;
        this.leftMessages--;
        return this.leftBytes >= 0 && this.leftMessages >= 0;
    }

    private fill(): void {
        const nowMs = this.nowMs(), seconds = (nowMs - this.filledMs) / MS_PER_SECOND, {bytesPerSecond, messagesPerSecond} = this.limits;
        this.filledMs = nowMs;
        this.leftBytes = Math.min(this.heldBytes, this.leftBytes + seconds * bytesPerSecond);
        this.leftMessages = Math.min(messagesPerSecond, this.leftMessages + seconds * messagesPerSecond);
    }
}
