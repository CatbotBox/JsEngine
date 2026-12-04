import {describe, expect, test} from "../../engine/testing/harness";
import {FETCH_RELAY_MESSAGE_TYPE} from "./fetchRelayProtocol";
import {serveFetchRelay} from "./fetchRelayServing";
import type {RelayableResponse} from "./fetchRelayServing";
import type {HttpRequestInit} from "./httpFetch";
import {relayedFetchOver} from "./relayedFetch";
import {ServerEventStream} from "./serverEvents";

type Listener = (event: {readonly data: unknown}) => void;

interface ServedCall {
    readonly url: string;
    readonly init: HttpRequestInit;
}

const OPEN_URL = "/__project/open";
const FILE_URL = "/__project/p1/file/scenes/main.scene.json";
const EVENTS_URL = "/__project/p1/events";
const PUT_BODY = "{\"name\":\"scene\"}";
const JSON_HEADERS = {"Content-Type": "application/json"};
const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const MISSING_TEXT = "{\"error\":\"no such file\"}";
const SERVER_DOWN = "the project server is not running";
const REBUILT_EVENT = "rebuilt";
const REBUILT_DATA = {workerUrl: "/__project/p1/worker.js?v=2"};
const NEVER_RETRY_MS = 60_000;
const WAIT_LIMIT_MS = 1000;
const FIRST_REQUEST_ID = 1;

class FakePort {
    public peer: FakePort | undefined;
    public readonly sent: unknown[] = [];
    private readonly listeners: Listener[] = [];

    public postMessage(message: unknown): void {
        this.sent.push(message);
        const data = structuredClone(message);
        const peer = this.peer;
        setTimeout(() => {
            for (const listener of [...peer?.listeners ?? []]) listener({data});
        }, 0);
    }

    public addEventListener(_type: "message", listener: Listener): void {
        this.listeners.push(listener);
    }
}

function connectedPorts(): {readonly caller: FakePort, readonly relay: FakePort} {
    const caller = new FakePort(), relay = new FakePort();
    caller.peer = relay;
    relay.peer = caller;
    return {caller, relay};
}

function waitFor(condition: () => boolean): Promise<void> {
    return new Promise((resolve, reject) => {
        const started = Date.now();
        const check = (): void => {
            if (condition()) resolve();
            else if (Date.now() - started > WAIT_LIMIT_MS) reject(new Error("timed out"));
            else setTimeout(check, 1);
        };
        check();
    });
}

interface StreamControl {
    readonly response: RelayableResponse;
    enqueue(text: string): void;
    readonly cancelled: () => boolean;
}

function streamingResponse(): StreamControl {
    let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
        start: started => {
            controller = started;
        },
        cancel: () => {
            cancelled = true;
        },
    });
    return {
        response: new Response(stream, {status: HTTP_OK}),
        enqueue: text => controller?.enqueue(new TextEncoder().encode(text)),
        cancelled: () => cancelled,
    };
}

async function rejectionOf(promise: Promise<unknown>): Promise<Error> {
    try {
        await promise;
    } catch (error) {
        return error as Error;
    }
    throw new Error("expected the promise to reject");
}

describe("the fetch relay (a worker's project server requests answered by the editor that launched it)", () => {
    test("a request arrives with its method, headers, body and cache; the answer carries the status and the whole body", async () => {
        const {caller, relay} = connectedPorts();
        const served: ServedCall[] = [];
        serveFetchRelay(relay, async (url, init = {}) => {
            served.push({url, init});
            return url === OPEN_URL ? new Response(new TextDecoder().decode(init.body as Uint8Array), {status: HTTP_OK}) : new Response(MISSING_TEXT, {status: HTTP_NOT_FOUND});
        });
        const fetch = relayedFetchOver(caller);
        const opened = await fetch(OPEN_URL, {method: "PUT", body: new TextEncoder().encode(PUT_BODY), headers: JSON_HEADERS, cache: "no-store"});
        const missing = await fetch(FILE_URL);
        expect([opened.ok, opened.status, await opened.text()]).toEqual([true, HTTP_OK, PUT_BODY]);
        expect([missing.ok, missing.status, new TextDecoder().decode(await missing.arrayBuffer())]).toEqual([false, HTTP_NOT_FOUND, MISSING_TEXT]);
        expect(served.map(call => [call.url, call.init.method, call.init.headers, call.init.cache])).toEqual([[OPEN_URL, "PUT", JSON_HEADERS, "no-store"], [FILE_URL, undefined, undefined, undefined]]);
    });

    test("a fetch that fails on the relay's side rejects the caller's fetch with its message", async () => {
        const {caller, relay} = connectedPorts();
        serveFetchRelay(relay, () => Promise.reject(new Error(SERVER_DOWN)));
        expect((await rejectionOf(relayedFetchOver(caller)(OPEN_URL))).message).toBe(SERVER_DOWN);
    });

    test("a request whose signal is already aborted rejects at once and is never sent", async () => {
        const {caller} = connectedPorts();
        const abort = new AbortController();
        abort.abort();
        await rejectionOf(relayedFetchOver(caller)(OPEN_URL, {signal: abort.signal}));
        expect(caller.sent).toEqual([]);
    });

    test("a server event stream over the relay gets each event as it is sent; closing it aborts the relayed request and cancels its body", async () => {
        const {caller, relay} = connectedPorts();
        const served: ServedCall[] = [];
        const events = streamingResponse();
        serveFetchRelay(relay, async (url, init = {}) => {
            served.push({url, init});
            return events.response;
        });
        const stream = new ServerEventStream(EVENTS_URL, {fetch: relayedFetchOver(caller), retryDelayMs: NEVER_RETRY_MS});
        const received: unknown[] = [];
        stream.on(REBUILT_EVENT, data => received.push(data));
        await waitFor(() => served.length === 1);
        events.enqueue(": connected\n\n");
        events.enqueue(`event: ${REBUILT_EVENT}\ndata: ${JSON.stringify(REBUILT_DATA)}\n\n`);
        await waitFor(() => received.length === 1);
        expect(received).toEqual([REBUILT_DATA]);
        stream.close();
        await waitFor(() => events.cancelled());
        expect(served[0].init.signal?.aborted).toBe(true);
        expect(caller.sent.at(-1)).toEqual({type: FETCH_RELAY_MESSAGE_TYPE, kind: "abort", requestId: FIRST_REQUEST_ID});
    });

    test("disposing the relay aborts the requests it is still answering and answers nothing more", async () => {
        const {caller, relay} = connectedPorts();
        const served: ServedCall[] = [];
        const events = streamingResponse();
        const serving = serveFetchRelay(relay, async (url, init = {}) => {
            served.push({url, init});
            return events.response;
        });
        const response = await relayedFetchOver(caller)(EVENTS_URL);
        const answered = relay.sent.length;
        serving.dispose();
        await waitFor(() => events.cancelled());
        expect(served[0].init.signal?.aborted).toBe(true);
        expect(relay.sent.length).toBe(answered);
        expect(response.status).toBe(HTTP_OK);
    });
});
