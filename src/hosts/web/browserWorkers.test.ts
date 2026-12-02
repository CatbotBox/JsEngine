import {describe, expect, test} from "../../engine/testing/harness";
import {browserWorkerFactory, browserWorkersIfIsolated} from "./browserWorkers";
import {WORKER_ENTRY_POINT} from "../../engine/platform/platform";
import {FakeBrowserWorker, fakeBrowserHost} from "./browserWorkerTestFixtures";

describe("browserWorkerFactory", () => {
    test("spawns from one blob URL per script and posts the spawn data first", () => {
        FakeBrowserWorker.created.length = 0;
        const host = fakeBrowserHost();
        const factory = browserWorkerFactory(host);
        const data = {bandIndex: 1};
        factory.spawn("function workerMain() {}", data);
        factory.spawn("function workerMain() {}", {bandIndex: 2});
        factory.spawn("function workerMain(other) {}", {});

        expect(host.blobs.length).toBe(2);
        const [first, second, third] = FakeBrowserWorker.created;
        expect(first.url).toBe("blob:1");
        expect(second.url).toBe("blob:1");
        expect(third.url).toBe("blob:2");
        const script = host.blobs[0].parts.join("");
        expect(script.startsWith("function workerMain() {}")).toBe(true);
        expect(script.includes(`${WORKER_ENTRY_POINT}(first.data`)).toBe(true);
        expect(host.blobs[0].options.type).toBe("text/javascript");
        expect(first.posted).toEqual([[data]]);
    });

    test("the handle forwards messages, errors and terminate, and has no unref", () => {
        FakeBrowserWorker.created.length = 0;
        const handle = browserWorkerFactory(fakeBrowserHost()).spawn("", {});
        const worker = FakeBrowserWorker.created[0];
        const buffer = new ArrayBuffer(4);
        handle.postMessage("plain");
        handle.postMessage("moved", [buffer]);
        expect(worker.posted.slice(1)).toEqual([["plain"], ["moved", [buffer]]]);

        const messages: unknown[] = [];
        const errors: unknown[] = [];
        handle.onMessage(message => messages.push(message));
        handle.onError(error => errors.push(error));
        worker.fire("message", {data: 7});
        const thrown = new Error("x");
        worker.fire("error", {error: thrown, message: "x"});
        worker.fire("error", {message: "only a message"});
        expect(messages).toEqual([7]);
        expect(errors).toEqual([thrown, "only a message"]);

        expect(handle.unref).toBeUndefined();
        handle.terminate();
        expect(worker.terminated).toBe(true);
    });

    test("a host without Worker, Blob or URL cannot be a factory", () => {
        expect(() => browserWorkerFactory({...fakeBrowserHost(), Worker: undefined})).toThrow("cannot spawn");
        expect(() => browserWorkerFactory({...fakeBrowserHost(), Blob: undefined})).toThrow("cannot spawn");
        expect(browserWorkersIfIsolated(fakeBrowserHost({crossOriginIsolated: false, SharedArrayBuffer}))).toBeUndefined();
        expect(browserWorkersIfIsolated(fakeBrowserHost({crossOriginIsolated: true}))).toBeUndefined();
        expect(browserWorkersIfIsolated(fakeBrowserHost({crossOriginIsolated: true, SharedArrayBuffer}))).toBeDefined();
    });

    if (typeof (globalThis as {Worker?: unknown}).Worker === "function") {
        test("a real Web Worker gets the spawn data first and later messages through its port", async () => {
            const source = `function ${WORKER_ENTRY_POINT}(data, port) {
                port.postMessage({first: data.greeting});
                port.onMessage(message => port.postMessage({echo: message}));
            }`;
            const handle = browserWorkerFactory().spawn(source, {greeting: "hello"});
            const received: unknown[] = [];
            const done = new Promise<void>(resolve => handle.onMessage(message => {
                received.push(message);
                if (received.length === 2) resolve();
            }));
            handle.postMessage("again");
            await done;
            handle.terminate();
            expect(received).toEqual([{first: "hello"}, {echo: "again"}]);
        });
    }
});
