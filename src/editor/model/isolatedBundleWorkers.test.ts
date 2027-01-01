import {describe, expect, test} from "../../engine/testing/harness";
import {nextTask} from "../../engine/testing/promises";
import type {HttpFetch} from "../project/httpFetch";
import {FakeProjectWorker} from "./fakeProjectWorker";
import {isolatedBundleWorkers, ISOLATED_SCRIPT_RUNNER_URL} from "./isolatedBundleWorkers";

const WORKER_URL = "/__project/p1/worker.js?v=1";
const PAGE = "https://site.example/app/app-gpu.worker.js";
const INIT_MESSAGE = {type: "init"};
const NO_ENTITIES = 0;

function answering(status: number, text: string): HttpFetch {
    return async () => ({ok: status === 200, status, text: async () => text, arrayBuffer: async () => new TextEncoder().encode(text).buffer as ArrayBuffer});
}

describe("isolatedBundleWorkers", () => {
    test("the worker is made from a data address, which has no origin, and gets the code before anything else", async () => {
        const spawned: string[] = [], worker = new FakeProjectWorker(WORKER_URL, NO_ENTITIES);
        const spawn = isolatedBundleWorkers(answering(200, "play();"), PAGE, url => {
            spawned.push(url);
            return worker;
        });
        spawn(WORKER_URL).postMessage(INIT_MESSAGE);
        await nextTask();
        expect(spawned).toEqual([ISOLATED_SCRIPT_RUNNER_URL]);
        expect(ISOLATED_SCRIPT_RUNNER_URL.startsWith("data:text/javascript;base64,")).toBe(true);
        expect(worker.posted).toEqual([`play();\n//# sourceURL=https://site.example${WORKER_URL}\n`, INIT_MESSAGE]);
    });

    test("code that cannot be read fails the worker instead of starting it", async () => {
        const failures: (string | undefined)[] = [];
        const worker = isolatedBundleWorkers(answering(404, JSON.stringify({error: "not built"})), PAGE, () => {
            throw new Error("no worker may start");
        })(WORKER_URL);
        worker.addEventListener("error", ({message}) => failures.push(message));
        await nextTask();
        expect(failures).toEqual([`could not read the game's code ${WORKER_URL}: not built`]);
    });
});
