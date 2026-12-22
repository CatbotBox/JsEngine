import {PhaseRun} from "./phaseRun";
import {benchPhases} from "./phases";
import {workerScope} from "./protocol";
import type {ReceiverMessage, RunRequest} from "./protocol";
import {failedPhase} from "./stats";
import {errorText} from "../../src/engine/debugging/errorText";

const scope = workerScope<ReceiverMessage, RunRequest>();

async function runAll(request: RunRequest): Promise<void> {
    for (const phase of benchPhases(request.backends)) {
        const result = await new PhaseRun(phase, request.canvas, request.warmupSeconds, request.seconds).run()
            .catch(error => failedPhase(phase, errorText(error)));
        scope.postMessage({type: "phase", result});
    }
    scope.postMessage({type: "done"});
}

scope.addEventListener("message", event => {
    if (event.data.type !== "run") return;
    runAll(event.data).catch(error => scope.postMessage({type: "error", message: errorText(error)}));
});
