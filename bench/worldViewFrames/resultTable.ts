import {formatMs} from "../_harness";
import {FRAME_INTERVAL_MS, phaseLabel} from "./phases";
import type {PhaseResult, Summary} from "./stats";

const LABEL_WIDTH = 40;
const COUNT_WIDTH = 6;
const NOT_MEASURED = "-";

function pair(summary: Summary): string {
    if (summary.count === 0) return `${NOT_MEASURED.padStart(7)} ${NOT_MEASURED.padStart(7)}`;
    return `${formatMs(summary.medianMs)} ${formatMs(summary.p95Ms)}`;
}

function count(value: number): string {
    return String(value).padStart(COUNT_WIDTH);
}

export function printHeader(): void {
    console.log(`budget ${FRAME_INTERVAL_MS.toFixed(1)} ms per frame; times are median / p95 ms`);
    console.log("post = nested world: copy into the outgoing buffer + postMessage; delivery = post to arrival in the UI world;");
    console.log("draw = UI world CPU time to put the frame into its pass; done = draw start to onSubmittedWorkDone (latency, not cost);");
    console.log("busy = GPU timestamps around copyExternalImageToTexture + the blit pass (timestamp-query, when the adapter has it);");
    console.log("dropped = expected 60 fps frames the UI world did not draw a new game frame for.");
    console.log([
        "phase".padEnd(LABEL_WIDTH), "  post med     p95", " deliv med     p95", "  draw med     p95", "  done med     p95", "  busy med     p95",
        " shown", "expect", "droppd", "supers", "backlg", "uiMiss", "nwMiss",
    ].join(" "));
}

export function printResult(result: PhaseResult): void {
    const label = phaseLabel(result.phase).padEnd(LABEL_WIDTH);
    if (result.errorOrUndefined !== undefined) {
        console.log(`${label} FAILED: ${result.errorOrUndefined}`);
        return;
    }
    const dropped = Math.max(0, result.expectedFrames - result.shownFrames);
    console.log([
        label, pair(result.post), pair(result.delivery), pair(result.draw), pair(result.gpuDone), pair(result.gpuBusy),
        count(result.shownFrames), count(result.expectedFrames), count(dropped), count(result.superseded), count(result.backlogged),
        count(result.uiMissedTicks), count(result.nestedMissedTicks),
    ].join(" "));
}
