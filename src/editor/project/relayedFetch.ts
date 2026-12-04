import {FETCH_RELAY_MESSAGE_TYPE, isFetchRelayAnswerMessage} from "./fetchRelayProtocol";
import type {FetchRelayAnswerMessage, FetchRelayCallMessage, RelayedRequestInit} from "./fetchRelayProtocol";
import type {HttpFetch, HttpRequestInit, HttpResponseLike} from "./httpFetch";
import type {StreamingFetch, StreamingResponse, StreamReaderLike} from "./serverEvents";

export interface FetchRelayPort {
    postMessage(message: FetchRelayCallMessage): void;
    addEventListener(type: "message", listener: (event: {readonly data: unknown}) => void): void;
}

type StreamRead = Awaited<ReturnType<StreamReaderLike["read"]>>;

const FIRST_REQUEST_ID = 1;
const ABORTED_TEXT = "the relayed request was aborted";
const STREAM_END: StreamRead = {done: true};

class RelayedBody implements StreamReaderLike {
    private readonly chunks: Uint8Array[] = [];
    private readonly waiting: (() => void)[] = [];
    private ended = false;
    private failure: Error | undefined;

    public push(bytes: Uint8Array): void {
        if (this.finished) return;
        this.chunks.push(bytes);
        this.wake();
    }

    public end(): void {
        if (this.finished) return;
        this.ended = true;
        this.wake();
    }

    public fail(error: Error): void {
        if (this.finished) return;
        this.failure = error;
        this.wake();
    }

    public async read(): Promise<StreamRead> {
        for (;;) {
            const chunk = this.chunks.shift();
            if (chunk !== undefined) return {done: false, value: chunk};
            if (this.failure !== undefined) throw this.failure;
            if (this.ended) return STREAM_END;
            await new Promise<void>(resume => this.waiting.push(resume));
        }
    }

    public async allBytes(): Promise<Uint8Array> {
        const parts: Uint8Array[] = [];
        let byteLength = 0;
        for (let read = await this.read(); !read.done; read = await this.read()) {
            if (read.value === undefined) continue;
            parts.push(read.value);
            byteLength += read.value.byteLength;
        }
        const joined = new Uint8Array(byteLength);
        let offset = 0;
        for (const part of parts) {
            joined.set(part, offset);
            offset += part.byteLength;
        }
        return joined;
    }

    private get finished(): boolean {
        return this.ended || this.failure !== undefined;
    }

    private wake(): void {
        for (const resume of this.waiting.splice(0)) resume();
    }
}

class RelayedResponse implements HttpResponseLike, StreamingResponse {
    public readonly body: {getReader(): StreamReaderLike};

    public constructor(public readonly ok: boolean, public readonly status: number, private readonly received: RelayedBody) {
        this.body = {getReader: () => received};
    }

    public async text(): Promise<string> {
        return new TextDecoder().decode(await this.received.allBytes());
    }

    public async arrayBuffer(): Promise<ArrayBuffer> {
        return (await this.received.allBytes()).buffer as ArrayBuffer;
    }
}

interface RelayedCall {
    receive(answer: FetchRelayAnswerMessage): void;
}

function nothingToStop(): void {
}

function abortReason(signal: AbortSignal): Error {
    const reason: unknown = signal.reason;
    return reason instanceof Error ? reason : new Error(ABORTED_TEXT);
}

function relayedInitOf(init: HttpRequestInit): RelayedRequestInit {
    const {method, body, headers, cache} = init;
    return {method, body, headers, cache};
}

export function relayedFetchOver(port: FetchRelayPort): HttpFetch & StreamingFetch {
    const calls = new Map<number, RelayedCall>();
    let nextRequestId = FIRST_REQUEST_ID;
    port.addEventListener("message", event => {
        if (isFetchRelayAnswerMessage(event.data)) calls.get(event.data.requestId)?.receive(event.data);
    });
    return (url: string, init: HttpRequestInit = {}) => new Promise<RelayedResponse>((resolve, reject) => {
        const signal = init.signal;
        if (signal?.aborted === true) {
            reject(abortReason(signal));
            return;
        }
        const requestId = nextRequestId++;
        let body: RelayedBody | undefined;
        let stopFollowingAbort = nothingToStop;
        const finish = (): void => {
            calls.delete(requestId);
            stopFollowingAbort();
        };
        const fail = (error: Error): void => {
            finish();
            if (body === undefined) reject(error);
            else body.fail(error);
        };
        if (signal !== undefined) {
            const abort = (): void => {
                port.postMessage({type: FETCH_RELAY_MESSAGE_TYPE, kind: "abort", requestId});
                fail(abortReason(signal));
            };
            signal.addEventListener("abort", abort);
            stopFollowingAbort = () => signal.removeEventListener("abort", abort);
        }
        calls.set(requestId, {receive: answer => {
            switch (answer.kind) {
                case "head":
                    if (body !== undefined) return;
                    body = new RelayedBody();
                    resolve(new RelayedResponse(answer.ok, answer.status, body));
                    return;
                case "chunk":
                    body?.push(answer.bytes);
                    return;
                case "end":
                    finish();
                    if (body === undefined) reject(new Error(`${url}: the relay ended the request without a response`));
                    else body.end();
                    return;
                case "failed":
                    fail(new Error(answer.error));
                    return;
            }
        }});
        port.postMessage({type: FETCH_RELAY_MESSAGE_TYPE, kind: "request", requestId, url, init: relayedInitOf(init)});
    });
}
