import {FrameClock} from "./frameClock";
import type {TickMeasured} from "./frameClock";
import {createFrameSource} from "./frameSources";
import type {FrameSource} from "./frameSources";
import {wallClockMs} from "./phases";
import type {FrameSchedule} from "./phases";
import {workerScope} from "./protocol";
import type {SenderMessage, SenderRequest} from "./protocol";
import {summarize} from "./stats";
import {errorText} from "../../src/engine/debugging/errorText";

const scope = workerScope<SenderMessage, SenderRequest>();
const postMs: number[] = [];
let source: FrameSource | undefined;
let clock: FrameClock | undefined;
let framesInFlight = 0;
let frameIndex = 0;
let backlogged = 0;

function tick(frameSource: FrameSource, measured: TickMeasured): void {
    if (framesInFlight >= frameSource.maxFramesInFlight) {
        if (measured === "measured") backlogged++;
        return;
    }
    frameSource.render(frameIndex++);
    const startedMs = performance.now();
    const {sent, transfer} = frameSource.outgoing();
    scope.postMessage({type: "frame", sentAtMs: wallClockMs(), sent}, transfer);
    if (measured === "measured") postMs.push(performance.now() - startedMs);
    framesInFlight++;
}

function start(schedule: FrameSchedule): void {
    const frameSource = source;
    if (frameSource === undefined) throw new Error("start before prepare");
    clock = new FrameClock(schedule, measured => tick(frameSource, measured), () => {});
    clock.start();
}

scope.addEventListener("message", event => {
    const request = event.data;
    try {
        switch (request.type) {
            case "prepare":
                createFrameSource(request.phase)
                    .then(created => {
                        source = created;
                        scope.postMessage({type: "ready"});
                    })
                    .catch(error => scope.postMessage({type: "error", message: errorText(error)}));
                break;
            case "start":
                start(request.schedule);
                break;
            case "ack":
                framesInFlight = Math.max(0, framesInFlight - 1);
                if (request.returnedBufferOrUndefined !== undefined) source?.give(request.returnedBufferOrUndefined);
                break;
            case "finish":
                scope.postMessage({type: "report", report: {post: summarize(postMs), backlogged, missedTicks: clock?.missedTicks ?? 0}});
                break;
        }
    } catch (error) {
        scope.postMessage({type: "error", message: errorText(error)});
    }
});
