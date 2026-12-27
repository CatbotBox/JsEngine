import {errorText} from "../../engine/debugging/errorText";
import type {HttpFetch, HttpRequestInit, HttpResponseLike} from "./httpFetch";
import {FRAMES_BATCH_QUERY_PARAMETER, HOSTED_GAME_QUERY_PARAMETER, HOSTED_GAME_ROUTE, MAX_FRAMES_REQUEST_BYTES, MAX_PLAYER_FRAME_BYTES, openedHostedGameOf} from "./hostedGameApi";
import type {HostedGameRequest, OpenedHostedGame} from "./hostedGameApi";
import {projectApiFailureOf, projectApiUrl} from "./projectServerApi";
import type {StreamingFetch, StreamReaderLike} from "./serverEvents";
import {StreamedFrameReader} from "./streamedFrames";

export type HostedGameFetch = HttpFetch & StreamingFetch;
export type RequestHeaders = Readonly<Record<string, string>>;

export interface HostedGameLinkListener {
    received(frames: Uint8Array[]): void;
    ended(reason: string): void;
}

export interface SendAgainLimits {
    readonly pauseMs: number;
    readonly giveUpAfterMs: number;
}

export const MAX_WAITING_FRAME_BYTES = 4 * MAX_FRAMES_REQUEST_BYTES;
export const HOSTING_CONNECTION_LOST = "the connection to the project server broke off";

const POST = "POST";
const NO_STORE: RequestCache = "no-store";
const JSON_TYPE = "application/json";
const BINARY_TYPE = "application/octet-stream";
const UNREADABLE_ANSWER = "the project server sent an answer this editor cannot read";
const TOO_MANY_WAITING = "the project server takes the messages to the players too slowly";
const NOTHING_WAITING = 0;
const FIRST_BATCH = 1;
const DEFAULT_SEND_AGAIN: SendAgainLimits = {pauseMs: 100, giveUpAfterMs: 5_000};

function joined(chunks: readonly Uint8Array[]): Uint8Array {
    const whole = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
    let offset = 0;
    for (const chunk of chunks) {
        whole.set(chunk, offset);
        offset += chunk.length;
    }
    return whole;
}

async function restOf(reader: StreamReaderLike): Promise<string> {
    const chunks: Uint8Array[] = [];
    for (;;) {
        const {done, value} = await reader.read();
        if (value !== undefined) chunks.push(value);
        if (done) return new TextDecoder().decode(joined(chunks));
    }
}

export class HostedGameLink {
    private readonly waiting: Uint8Array[] = [];
    private waitingBytes = NOTHING_WAITING;
    private nextBatch = FIRST_BATCH;
    private sending = false;
    private closed = false;
    private listener: HostedGameLinkListener | undefined;

    private constructor(
        private readonly fetch: HostedGameFetch,
        private readonly headers: RequestHeaders,
        private readonly abort: AbortController,
        private readonly reader: StreamReaderLike,
        private readonly frames: StreamedFrameReader,
        private readonly unread: Uint8Array[],
        public readonly address: OpenedHostedGame,
        private readonly sendAgain: SendAgainLimits,
    ) {
    }

    public static async open(fetch: HostedGameFetch, headers: RequestHeaders, request: HostedGameRequest, sendAgain = DEFAULT_SEND_AGAIN): Promise<HostedGameLink> {
        const abort = new AbortController(), streaming: StreamingFetch = fetch;
        const response = await streaming(projectApiUrl(HOSTED_GAME_ROUTE), {method: POST, body: JSON.stringify(request), headers: {...headers, "Content-Type": JSON_TYPE}, cache: NO_STORE, signal: abort.signal});
        const reader = response.body?.getReader();
        if (reader === undefined) throw new Error(UNREADABLE_ANSWER);
        if (!response.ok) throw new Error(projectApiFailureOf(await restOf(reader), response.status).message);
        const frames = new StreamedFrameReader(MAX_PLAYER_FRAME_BYTES), first: Uint8Array[] = [];
        while (first.length === 0) {
            const {done, value} = await reader.read();
            if (done) throw new Error(HOSTING_CONNECTION_LOST);
            if (value !== undefined) first.push(...frames.push(value));
        }
        const [opening, ...unread] = first, address = openedHostedGameOf(new TextDecoder().decode(opening));
        if (address !== undefined) return new HostedGameLink(fetch, headers, abort, reader, frames, unread, address, sendAgain);
        abort.abort();
        throw new Error(UNREADABLE_ANSWER);
    }

    public follow(listener: HostedGameLinkListener): void {
        this.listener = listener;
        void this.read().catch((error: unknown) => this.end(`${HOSTING_CONNECTION_LOST}: ${errorText(error)}`));
    }

    public send(frames: readonly Uint8Array[]): void {
        if (this.closed) return;
        for (const frame of frames) {
            this.waiting.push(frame);
            this.waitingBytes += frame.length;
        }
        if (this.waitingBytes > MAX_WAITING_FRAME_BYTES) this.end(TOO_MANY_WAITING);
        else if (!this.sending) void this.sendWaiting();
    }

    public close(): void {
        if (this.closed) return;
        this.closed = true;
        this.abort.abort();
    }

    private async read(): Promise<void> {
        this.pass(this.unread.splice(0));
        while (!this.closed) {
            const {done, value} = await this.reader.read();
            if (done) return this.end(HOSTING_CONNECTION_LOST);
            if (value !== undefined) this.pass(this.frames.push(value));
        }
    }

    private pass(frames: readonly Uint8Array[]): void {
        const filled = frames.filter(frame => frame.length > 0);
        if (filled.length > 0 && !this.closed) this.listener?.received(filled);
    }

    private async sendWaiting(): Promise<void> {
        this.sending = true;
        const url = `${projectApiUrl(HOSTED_GAME_ROUTE)}?${HOSTED_GAME_QUERY_PARAMETER}=${encodeURIComponent(this.address.id)}&${FRAMES_BATCH_QUERY_PARAMETER}=`;
        const init: Omit<HttpRequestInit, "body"> = {method: POST, headers: {...this.headers, "Content-Type": BINARY_TYPE}, signal: this.abort.signal};
        try {
            while (this.waiting.length > 0 && !this.closed) {
                const response = await this.answerTo(url + this.nextBatch++, {...init, body: joined(this.takeWaiting())});
                const answer = await response.text();
                if (!response.ok) throw new Error(projectApiFailureOf(answer, response.status).message);
            }
        } catch (error) {
            this.end(`${HOSTING_CONNECTION_LOST}: ${errorText(error)}`);
        } finally {
            this.sending = false;
        }
    }

    private async answerTo(url: string, init: HttpRequestInit): Promise<HttpResponseLike> {
        const giveUpMs = performance.now() + this.sendAgain.giveUpAfterMs;
        for (;;) {
            try {
                return await this.fetch(url, init);
            } catch (error) {
                if (this.closed || performance.now() >= giveUpMs) throw error;
                await new Promise(done => setTimeout(done, this.sendAgain.pauseMs));
            }
        }
    }

    private takeWaiting(): Uint8Array[] {
        let count = 0, bytes = 0;
        while (count < this.waiting.length && (count === 0 || bytes + this.waiting[count].length <= MAX_FRAMES_REQUEST_BYTES)) bytes += this.waiting[count++].length;
        this.waitingBytes -= bytes;
        return this.waiting.splice(0, count);
    }

    private end(reason: string): void {
        if (this.closed) return;
        this.close();
        this.listener?.ended(reason);
    }
}
