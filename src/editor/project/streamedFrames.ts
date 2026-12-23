const LENGTH_BYTES = 4;
const LENGTH_OFFSET = 0;
const LITTLE_ENDIAN = true;

export const STREAMED_MEMBER_QUERY_PARAMETER = "member";

export function streamedFrame(payload: Uint8Array): Uint8Array {
    const frame = new Uint8Array(LENGTH_BYTES + payload.length);
    new DataView(frame.buffer).setUint32(LENGTH_OFFSET, payload.length, LITTLE_ENDIAN);
    frame.set(payload, LENGTH_BYTES);
    return frame;
}

export class StreamedFrameReader {
    private readonly length = new Uint8Array(LENGTH_BYTES);
    private filling = this.length;
    private filled = 0;

    public constructor(private readonly maxPayloadBytes: number) {
    }

    public push(chunk: Uint8Array): Uint8Array[] {
        const payloads: Uint8Array[] = [];
        let read = 0;
        while (read < chunk.length) {
            const taken = chunk.subarray(read, read + this.filling.length - this.filled);
            this.filling.set(taken, this.filled);
            this.filled += taken.length;
            read += taken.length;
            if (this.filled === this.filling.length) this.finish(payloads);
        }
        return payloads;
    }

    private finish(payloads: Uint8Array[]): void {
        this.filled = 0;
        if (this.filling !== this.length) {
            payloads.push(this.filling);
            this.filling = this.length;
            return;
        }
        const payloadBytes = new DataView(this.length.buffer).getUint32(LENGTH_OFFSET, LITTLE_ENDIAN);
        if (payloadBytes > this.maxPayloadBytes) throw new Error(`a ${payloadBytes}-byte message is above the ${this.maxPayloadBytes}-byte cap`);
        if (payloadBytes === 0) payloads.push(new Uint8Array(0));
        else this.filling = new Uint8Array(payloadBytes);
    }
}
