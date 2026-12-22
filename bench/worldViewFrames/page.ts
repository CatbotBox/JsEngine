import {FRAME_BACKENDS} from "./phases";
import type {FrameBackend} from "./phases";
import {BACKEND_SEPARATOR, BACKENDS_PARAMETER, PAGE_RESULT_PATH, SECONDS_PARAMETER, WARMUP_PARAMETER} from "./pageUrl";
import type {ReceiverMessage, RunRequest} from "./protocol";
import {errorText} from "../../src/engine/debugging/errorText";

const RECEIVER_WORKER_URL = "receiver.worker.js";

function report(message: ReceiverMessage): void {
    void fetch(PAGE_RESULT_PATH, {method: "POST", headers: {"content-type": "application/json"}, body: JSON.stringify(message)});
}

function startBench(): void {
    const parameters = new URLSearchParams(location.search);
    const backends = (parameters.get(BACKENDS_PARAMETER) ?? FRAME_BACKENDS.join(BACKEND_SEPARATOR)).split(BACKEND_SEPARATOR)
        .filter((name): name is FrameBackend => FRAME_BACKENDS.includes(name as FrameBackend));
    const canvas = document.querySelector("canvas");
    if (canvas === null) throw new Error("the bench page has no canvas");
    const offscreen = canvas.transferControlToOffscreen();
    const receiver = new Worker(RECEIVER_WORKER_URL, {type: "module"});
    receiver.addEventListener("message", (event: MessageEvent<ReceiverMessage>) => report(event.data));
    receiver.addEventListener("error", event => report({type: "error", message: `UI world failed: ${event.message}`}));
    const request: RunRequest = {
        type: "run", backends, canvas: offscreen,
        seconds: Number(parameters.get(SECONDS_PARAMETER)), warmupSeconds: Number(parameters.get(WARMUP_PARAMETER)),
    };
    receiver.postMessage(request, [offscreen]);
}

try {
    startBench();
} catch (error) {
    report({type: "error", message: errorText(error)});
}
