import {describe, expect, test} from "../../engine/testing/harness";
import type {HttpFetch, HttpResponseLike} from "../project/httpFetch";
import {FakeProjectWorker} from "./fakeProjectWorker";
import {fetchedBundleWorkers} from "./fetchedBundleWorkers";
import type {ScriptObjectUrls} from "./fetchedBundleWorkers";

const WORKER_URL = "/__project/p1/worker.js?v=1";
const BUNDLE_TEXT = "self.postMessage({type: \"ready\"});";
const OBJECT_URL = "blob:bundle-1";
const ENTITY_COUNT = 0;
const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const UNKNOWN_PROJECT = "unknown project id p1; open the project again";
const INIT_MESSAGE = {type: "init", surface: {kind: "cells", columns: 0, rows: 0}};
const LISTING_MESSAGE = {type: "jsengine-project-files", kind: "listing", files: []};

interface Deferred<T> {
    readonly promise: Promise<T>;
    resolve(value: T): void;
}

function deferred<T>(): Deferred<T> {
    let resolve: (value: T) => void = () => undefined;
    const promise = new Promise<T>(onResolve => resolve = onResolve);
    return {promise, resolve};
}

function textResponse(status: number, text: string): HttpResponseLike {
    const bytes = new TextEncoder().encode(text);
    return {ok: status === HTTP_OK, status, text: async () => text, arrayBuffer: async () => bytes.buffer};
}

class RecordingObjectUrls implements ScriptObjectUrls {
    public readonly scripts: Blob[] = [];
    public readonly revoked: string[] = [];

    public createObjectURL(script: Blob): string {
        this.scripts.push(script);
        return OBJECT_URL;
    }

    public revokeObjectURL(url: string): void {
        this.revoked.push(url);
    }
}

interface Spawning {
    readonly answer: Deferred<HttpResponseLike>;
    readonly fetched: string[];
    readonly spawned: FakeProjectWorker[];
    readonly urls: RecordingObjectUrls;
    readonly worker: ReturnType<ReturnType<typeof fetchedBundleWorkers>>;
}

function spawning(): Spawning {
    const answer = deferred<HttpResponseLike>();
    const fetched: string[] = [];
    const spawned: FakeProjectWorker[] = [];
    const urls = new RecordingObjectUrls();
    const fetch: HttpFetch = url => {
        fetched.push(url);
        return answer.promise;
    };
    const workers = fetchedBundleWorkers(fetch, scriptUrl => {
        const worker = new FakeProjectWorker(scriptUrl, ENTITY_COUNT);
        spawned.push(worker);
        return worker;
    }, urls);
    return {answer, fetched, spawned, urls, worker: workers(WORKER_URL)};
}

function nextTask(): Promise<void> {
    return new Promise(done => setTimeout(done, 0));
}

describe("fetchedBundleWorkers (a worker without a server URL spawns a project's editor worker from its fetched bundle)", () => {
    test("messages and listeners from before the bundle arrives reach the spawned worker in order; it runs the fetched bundle", async () => {
        const {answer, fetched, spawned, urls, worker} = spawning();
        const received: unknown[] = [];
        worker.postMessage(INIT_MESSAGE);
        worker.addEventListener("message", event => received.push(event.data));
        worker.postMessage(LISTING_MESSAGE);
        expect(fetched).toEqual([WORKER_URL]);
        expect(spawned.length).toBe(0);
        answer.resolve(textResponse(HTTP_OK, BUNDLE_TEXT));
        await nextTask();
        expect(spawned.map(each => each.url)).toEqual([OBJECT_URL]);
        expect(await urls.scripts[0].text()).toBe(BUNDLE_TEXT);
        expect(spawned[0].posted).toEqual([INIT_MESSAGE, LISTING_MESSAGE]);
        spawned[0].ready();
        worker.postMessage(LISTING_MESSAGE);
        expect(received).toEqual([{type: "ready"}]);
        expect(spawned[0].posted.length).toBe(3);
        worker.terminate();
        expect(spawned[0].terminated).toBe(true);
        expect(urls.revoked).toEqual([OBJECT_URL]);
    });

    test("a bundle the server cannot give reaches the error listeners, naming the worker URL, and spawns nothing", async () => {
        const {answer, spawned, worker} = spawning();
        const errors: (string | undefined)[] = [];
        worker.addEventListener("error", event => errors.push(event.message));
        answer.resolve(textResponse(HTTP_NOT_FOUND, JSON.stringify({error: UNKNOWN_PROJECT})));
        await nextTask();
        expect(spawned.length).toBe(0);
        expect(errors).toEqual([`could not fetch the editor worker ${WORKER_URL}: ${UNKNOWN_PROJECT}`]);
    });

    test("terminated before the bundle arrives, the worker is stopped as soon as it spawns and its script URL is released", async () => {
        const {answer, spawned, urls, worker} = spawning();
        worker.postMessage(INIT_MESSAGE);
        worker.terminate();
        answer.resolve(textResponse(HTTP_OK, BUNDLE_TEXT));
        await nextTask();
        expect(spawned.map(each => [each.terminated, each.posted.length])).toEqual([[true, 0]]);
        expect(urls.revoked).toEqual([OBJECT_URL]);
    });
});
