import {FETCH_RELAY_MESSAGE_TYPE, isFetchRelayCallMessage} from "./fetchRelayProtocol";
import type {FetchRelayAnswerMessage, FetchRelayRequestMessage} from "./fetchRelayProtocol";
import type {HttpRequestInit, HttpResponseLike} from "./httpFetch";
import type {StreamReaderLike} from "./serverEvents";

export interface CancellableReader extends StreamReaderLike {
    cancel?(): Promise<void>;
}

export interface RelayableResponse extends HttpResponseLike {
    readonly body?: {getReader(): CancellableReader} | null;
}

export type RelayableFetch = (url: string, init?: HttpRequestInit) => Promise<RelayableResponse>;

export interface FetchRelayServedPort {
    postMessage(message: FetchRelayAnswerMessage, transfer: Transferable[]): void;
    addEventListener(type: "message", listener: (event: {readonly data: unknown}) => void): void;
}

export interface FetchRelayServing {
    dispose(): void;
}

type ChunkSink = (bytes: Uint8Array) => void;

const NO_TRANSFER: Transferable[] = [];

function describeError(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

async function relayBody(response: RelayableResponse, signal: AbortSignal, send: ChunkSink): Promise<void> {
    const body = response.body;
    if (body === undefined || body === null) {
        send(new Uint8Array(await response.arrayBuffer()));
        return;
    }
    const reader = body.getReader();
    const cancel = (): void => void reader.cancel?.().catch(() => undefined);
    if (signal.aborted) {
        cancel();
        return;
    }
    signal.addEventListener("abort", cancel);
    try {
        for (;;) {
            const {done, value} = await reader.read();
            if (done || signal.aborted) return;
            if (value !== undefined) send(value);
        }
    } finally {
        signal.removeEventListener("abort", cancel);
    }
}

export function serveFetchRelay(port: FetchRelayServedPort, fetch: RelayableFetch): FetchRelayServing {
    let disposed = false;
    const running = new Map<number, AbortController>();
    const post = (message: FetchRelayAnswerMessage, transfer: Transferable[] = NO_TRANSFER): void => {
        if (!disposed) port.postMessage(message, transfer);
    };
    const answer = async (request: FetchRelayRequestMessage): Promise<void> => {
        const {requestId} = request;
        const {method, body, headers, cache} = request.init;
        const abort = new AbortController();
        const signal = abort.signal;
        running.set(requestId, abort);
        const sendChunk = (bytes: Uint8Array): void => {
            if (bytes.byteLength === 0 || signal.aborted) return;
            const owned = bytes.slice();
            post({type: FETCH_RELAY_MESSAGE_TYPE, kind: "chunk", requestId, bytes: owned}, [owned.buffer]);
        };
        try {
            const response = await fetch(request.url, {method, body, headers, cache, signal});
            if (!signal.aborted) post({type: FETCH_RELAY_MESSAGE_TYPE, kind: "head", requestId, ok: response.ok, status: response.status});
            await relayBody(response, signal, sendChunk);
            if (!signal.aborted) post({type: FETCH_RELAY_MESSAGE_TYPE, kind: "end", requestId});
        } catch (error) {
            if (!signal.aborted) post({type: FETCH_RELAY_MESSAGE_TYPE, kind: "failed", requestId, error: describeError(error)});
        } finally {
            if (running.get(requestId) === abort) running.delete(requestId);
        }
    };
    port.addEventListener("message", event => {
        const message = event.data;
        if (disposed || !isFetchRelayCallMessage(message)) return;
        if (message.kind === "request") void answer(message);
        else running.get(message.requestId)?.abort();
    });
    return {
        dispose(): void {
            disposed = true;
            for (const abort of running.values()) abort.abort();
            running.clear();
        },
    };
}
