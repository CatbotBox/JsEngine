import {MalformedNetworkMessageError} from "./malformedNetworkMessageError";

export const LARGEST_PRIVATE_NEWS_BYTES = 8_388_608;

const FLAGS_OFFSET = 0;
const FLAG_BYTES = 1;
const FIRST_PART = 1;
const LAST_PART = 2;
const PART_BYTES = 16_384;
const NONE = 0;

export class OutgoingParts {
    private sentBytes = NONE;

    public constructor(private readonly news: Uint8Array) {
    }

    public get isDone(): boolean {
        return this.sentBytes === this.news.length;
    }

    public next(largestPayloadBytes: number): Uint8Array {
        const from = this.sentBytes, to = Math.min(this.news.length, from + Math.min(PART_BYTES, largestPayloadBytes - FLAG_BYTES)), payload = new Uint8Array(FLAG_BYTES + to - from);
        payload[FLAGS_OFFSET] = (from === NONE ? FIRST_PART : NONE) | (to === this.news.length ? LAST_PART : NONE);
        payload.set(this.news.subarray(from, to), FLAG_BYTES);
        this.sentBytes = to;
        return payload;
    }
}

export class IncomingParts {
    private readonly parts: Uint8Array[] = [];
    private bytes = NONE;
    private hasBegun = false;

    public clear(): void {
        this.parts.length = 0;
        this.bytes = NONE;
        this.hasBegun = false;
    }

    public newsWith(payload: Uint8Array): Uint8Array | undefined {
        const flags = payload[FLAGS_OFFSET];
        if (flags === undefined || (flags & ~(FIRST_PART | LAST_PART)) !== NONE) throw new MalformedNetworkMessageError("a part of private state does not have its form");
        if ((flags & FIRST_PART) !== NONE) {
            this.clear();
            this.hasBegun = true;
        }
        if (!this.hasBegun) throw new MalformedNetworkMessageError("private state goes on without a first part");
        const part = payload.subarray(FLAG_BYTES);
        this.parts.push(part);
        this.bytes += part.length;
        if (this.bytes > LARGEST_PRIVATE_NEWS_BYTES) throw new MalformedNetworkMessageError(`private state takes more than ${LARGEST_PRIVATE_NEWS_BYTES} bytes`);
        if ((flags & LAST_PART) === NONE) return undefined;
        const news = new Uint8Array(this.bytes);
        let offset = NONE;
        for (const each of this.parts) {
            news.set(each, offset);
            offset += each.length;
        }
        this.clear();
        return news;
    }
}
