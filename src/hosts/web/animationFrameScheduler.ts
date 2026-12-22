import type {CappedPacingKind, FrameCallback, FramePacing, FrameScheduler, PresentationBacklog} from "../../engine/platform/platform";
import {ASSUMED_DISPLAY_INTERVAL_MS, INTERVAL_CAPPED_PACING} from "../../engine/platform/framePacing";
import {FrameCap} from "../../engine/platform/frameCap";
import {timerFrameScheduler} from "../../engine/platform/timerFrameScheduler";

const NO_FRAME_YET_MS = Number.NEGATIVE_INFINITY;

export interface AnimationFrameHost {
    requestAnimationFrame(callback: (timestampMs: number) => void): number;
    cancelAnimationFrame(handle: number): void;
}

export interface MaybeAnimationFrameHost {
    readonly requestAnimationFrame?: AnimationFrameHost["requestAnimationFrame"];
    readonly cancelAnimationFrame?: AnimationFrameHost["cancelAnimationFrame"];
}

export function animationFrameHostOf(host: MaybeAnimationFrameHost): AnimationFrameHost | undefined {
    const {requestAnimationFrame, cancelAnimationFrame} = host;
    if (requestAnimationFrame === undefined || cancelAnimationFrame === undefined) return undefined;
    return {
        requestAnimationFrame: callback => requestAnimationFrame.call(host, callback),
        cancelAnimationFrame: handle => cancelAnimationFrame.call(host, handle),
    };
}

export function displayFrameScheduler(
    host: MaybeAnimationFrameHost,
    now: () => number,
    cappedPacing: CappedPacingKind = INTERVAL_CAPPED_PACING,
): FrameScheduler {
    const timers = timerFrameScheduler(now);
    const animationFrames = animationFrameHostOf(host);
    return animationFrames === undefined ? timers : animationFrameScheduler(animationFrames, timers, cappedPacing);
}

export function animationFrameScheduler(
    host: AnimationFrameHost,
    fallback: FrameScheduler,
    cappedPacing: CappedPacingKind = INTERVAL_CAPPED_PACING,
): FrameScheduler {
    return {
        cappedPacing,
        start(pacing: FramePacing, onFrame: FrameCallback, backlog?: PresentationBacklog): () => void {
            if (pacing.kind !== "display") return fallback.start(pacing, onFrame, backlog);
            return startDisplayFrames(host, pacing.capIntervalMs, onFrame);
        },
    };
}

function startDisplayFrames(host: AnimationFrameHost, capIntervalMs: number | undefined, onFrame: FrameCallback): () => void {
    let running = true;
    let previousTimestampMs = NO_FRAME_YET_MS;
    let handle = 0;
    const capOrNone = capIntervalMs === undefined ? undefined : new FrameCap(capIntervalMs);

    const onAnimationFrame = (timestampMs: number): void => {
        if (!running) return;
        const firstFrame = previousTimestampMs === NO_FRAME_YET_MS;
        const displayIntervalMs = firstFrame ? ASSUMED_DISPLAY_INTERVAL_MS : timestampMs - previousTimestampMs;
        previousTimestampMs = timestampMs;
        const due = capOrNone === undefined || capOrNone.allows(timestampMs, displayIntervalMs);
        if (due) onFrame(timestampMs);
        if (running) handle = host.requestAnimationFrame(onAnimationFrame);
    };

    handle = host.requestAnimationFrame(onAnimationFrame);
    return () => {
        running = false;
        host.cancelAnimationFrame(handle);
    };
}
