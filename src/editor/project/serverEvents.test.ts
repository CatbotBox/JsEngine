import {describe, expect, test} from "../../engine/testing/harness";
import {ServerEventStream, SILENT_CHECKS_BEFORE_RECONNECTING} from "./serverEvents";
import {ServerEventParser} from "./serverEventParser";
import type {ServerConnection, StreamingFetch, StreamingResponse} from "./serverEvents";

const RETRY_DELAY_MS = 1;
const NEVER_WITHIN_A_TEST_MS = 3_600_000;
const SILENCE_CHECK_MS = 10;
const REFUSED: StreamingResponse = {ok: false, status: 404, body: null};

function scriptedResponse(chunks: readonly string[]): StreamingResponse {
    const encoded = chunks.map(chunk => new TextEncoder().encode(chunk));
    let index = 0;
    return {
        ok: true,
        status: 200,
        body: {
            getReader: () => ({
                read: async () => index < encoded.length ? {done: false, value: encoded[index++]} : {done: true},
            }),
        },
    };
}

function waitFor(condition: () => boolean): Promise<void> {
    return new Promise((resolve, reject) => {
        const started = Date.now();
        const check = () => {
            if (condition()) resolve();
            else if (Date.now() - started > 1000) reject(new Error("timed out"));
            else setTimeout(check, 1);
        };
        check();
    });
}

describe("ServerEventParser", () => {
    test("dispatches named events at blank lines, joining data lines and ignoring comments", () => {
        const parser = new ServerEventParser();
        expect(parser.push(": connected\n\nevent: rebuilt\ndata: {\"workerUrl\"")).toEqual([]);
        expect(parser.push(":\"/w.js\"}\n\r\ndata: a\ndata: b\n\n")).toEqual([
            {name: "rebuilt", data: "{\"workerUrl\":\"/w.js\"}"},
            {name: "message", data: "a\nb"},
        ]);
    });
});

describe("ServerEventStream", () => {
    test("delivers parsed JSON to listeners of the event name and reconnects after the stream ends", async () => {
        const responses = [
            scriptedResponse(["event: files-changed\ndata: {\"paths\":[\"a\"]}\n", "\n"]),
            scriptedResponse(["event: files-changed\ndata: {\"paths\":[\"b\"]}\n\nevent: other\ndata: 1\n\n"]),
        ];
        let fetches = 0;
        const fetch: StreamingFetch = async () => responses[Math.min(fetches++, responses.length - 1)];
        const stream = new ServerEventStream("/events", {fetch, retryDelayMs: RETRY_DELAY_MS});
        const received: unknown[] = [];
        stream.on("files-changed", data => received.push(data));
        await waitFor(() => received.length >= 2);
        stream.close();
        expect(received.slice(0, 2)).toEqual([{paths: ["a"]}, {paths: ["b"]}]);
        expect(fetches >= 2).toBe(true);
    });

    test("keeps retrying after failed connections and stops once closed", async () => {
        let fetches = 0;
        const fetch: StreamingFetch = async () => {
            fetches++;
            if (fetches < 3) throw new Error("connection refused");
            return scriptedResponse(["event: rebuilt\ndata: {\"workerUrl\":\"/x\"}\n\n"]);
        };
        const stream = new ServerEventStream("/events", {fetch, retryDelayMs: RETRY_DELAY_MS});
        const received: unknown[] = [];
        stream.on("rebuilt", data => received.push(data));
        await waitFor(() => received.length === 1);
        stream.close();
        const afterClose = fetches;
        await new Promise(done => setTimeout(done, RETRY_DELAY_MS * 20));
        expect(fetches).toBe(afterClose);
        expect(received).toEqual([{workerUrl: "/x"}]);
    });

    test("tells when the server cannot be reached, when it refuses and when it is back, and waits for whoever acts on that", async () => {
        const answers: (() => StreamingResponse)[] = [() => scriptedResponse([]), () => {
            throw new Error("connection refused");
        }, () => REFUSED, () => scriptedResponse([])];
        const steps: string[] = [];
        const stream = new ServerEventStream("/events", {fetch: async () => {
            steps.push("fetch");
            return answers.shift()!();
        }, retryDelayMs: RETRY_DELAY_MS});
        const seen: ServerConnection[] = [];
        stream.onConnection(async connection => {
            seen.push(connection);
            if (seen.length === 4) stream.close();
            await new Promise(done => setTimeout(done, RETRY_DELAY_MS * 5));
            steps.push(connection.kind);
        });
        stream.on("rebuilt", () => undefined);
        await waitFor(() => steps.filter(step => step !== "fetch").length === 4);
        expect(seen).toEqual([{kind: "open", reopened: false}, {kind: "unreachable"}, {kind: "refused", status: 404}, {kind: "open", reopened: true}]);
        expect(steps.slice(steps.indexOf("unreachable"))).toEqual(["unreachable", "fetch", "refused", "fetch", "open"]);
    });

    test("connects again when nothing arrives for a while, neither events nor signs of life, and not while something does", async () => {
        const never = new Promise<never>(() => undefined);
        const lively = new TextEncoder().encode(": keepalive\n\n");
        const aborted: number[] = [];
        let fetches = 0, chunksRead = 0;
        const stream = new ServerEventStream("/events", {fetch: async (_url, {signal}) => {
            const own = ++fetches;
            signal!.addEventListener("abort", () => aborted.push(own));
            if (own === 1) return await never;
            return {ok: true, status: 200, body: {getReader: () => ({
                read: async () => {
                    if (own === 2 && chunksRead === SILENT_CHECKS_BEFORE_RECONNECTING * 2) return await never;
                    chunksRead++;
                    await new Promise(done => setTimeout(done, SILENCE_CHECK_MS));
                    return {done: false, value: lively};
                },
            })}};
        }, retryDelayMs: RETRY_DELAY_MS, silenceCheckMs: SILENCE_CHECK_MS});
        const seen: ServerConnection[] = [];
        stream.onConnection(connection => void seen.push(connection));
        stream.on("rebuilt", () => undefined);
        await waitFor(() => fetches === 3);
        expect([aborted, chunksRead >= SILENT_CHECKS_BEFORE_RECONNECTING * 2]).toEqual([[1, 2], true]);
        await waitFor(() => seen.length === 3);
        expect(seen).toEqual([{kind: "unreachable"}, {kind: "open", reopened: false}, {kind: "open", reopened: true}]);
        stream.close();
    });

    test("asks no more once told to stop, whether it reads or waits then, until it is told to try now", async () => {
        let fetches = 0;
        const stream = new ServerEventStream("/events", {fetch: async () => {
            fetches++;
            return scriptedResponse(["event: ended\ndata: {}\n\n"]);
        }, retryDelayMs: RETRY_DELAY_MS});
        stream.on("ended", () => stream.stopRetrying());
        await new Promise(done => setTimeout(done, RETRY_DELAY_MS * 20));
        expect(fetches).toBe(1);
        stream.stopRetrying();
        stream.retryNow();
        await waitFor(() => fetches === 2);
        await new Promise(done => setTimeout(done, RETRY_DELAY_MS * 20));
        expect(fetches).toBe(2);
        stream.close();
    });

    test("a wait that has begun ends too when it is told to stop, and trying now brings the retries back", async () => {
        let fetches = 0;
        const stream = new ServerEventStream("/events", {fetch: async () => {
            fetches++;
            return REFUSED;
        }, retryDelayMs: SILENCE_CHECK_MS});
        stream.on("ended", () => undefined);
        await waitFor(() => fetches === 1);
        await new Promise(done => setTimeout(done, 0));
        stream.stopRetrying();
        await new Promise(done => setTimeout(done, SILENCE_CHECK_MS * 5));
        expect(fetches).toBe(1);
        stream.retryNow();
        await waitFor(() => fetches >= 3);
        stream.close();
    });

    test("retryNow ends the wait before the next attempt", async () => {
        let fetches = 0;
        const stream = new ServerEventStream("/events", {fetch: async () => {
            fetches++;
            return REFUSED;
        }, retryDelayMs: NEVER_WITHIN_A_TEST_MS});
        stream.on("rebuilt", () => undefined);
        await new Promise(done => setTimeout(done, RETRY_DELAY_MS));
        expect(fetches).toBe(1);
        stream.retryNow();
        await waitFor(() => fetches === 2);
        stream.close();
    });

    test("does not connect until something listens", async () => {
        let fetches = 0;
        const stream = new ServerEventStream("/events", {fetch: async () => {
            fetches++;
            return scriptedResponse([]);
        }, retryDelayMs: RETRY_DELAY_MS});
        await new Promise(done => setTimeout(done, RETRY_DELAY_MS * 5));
        expect(fetches).toBe(0);
        stream.close();
    });
});
