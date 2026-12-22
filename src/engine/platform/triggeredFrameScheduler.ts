import type {FrameCallback, FramePacing, FrameScheduler, PresentationBacklog} from "./platform";
import {DISPLAY_CAPPED_PACING} from "./framePacing";
import {FrameCap} from "./frameCap";
import {createTaskYield} from "./taskYield";
import type {TaskYield, TaskYieldHost} from "./taskYield";

export const TRIGGER_SILENCE_MS = 100;

const NO_WAITING_TRIGGERS = 0;
const ONE_TRIGGER = 1;
const NO_WAIT_MS = 0;

export interface FrameTriggers {
    trigger(): void;
}

export interface TriggeredFrameScheduler extends FrameScheduler, FrameTriggers {
}

type DisplayPacing = Extract<FramePacing, {readonly kind: "display"}>;

interface TriggeredFramesSetup {
    readonly now: () => number;
    readonly timers: TaskYieldHost;
    readonly ownClock: FrameScheduler;
    readonly waitingTriggerLimit: number;
    readonly pacing: DisplayPacing;
    readonly onFrame: FrameCallback;
    readonly backlog: PresentationBacklog | undefined;
}

class TriggeredFrames implements FrameTriggers {
    private readonly taskYield: TaskYield;
    private readonly capOrNone: FrameCap | undefined;
    private waitingTriggers = NO_WAITING_TRIGGERS;
    private frameScheduled = false;
    private running = true;
    private lastTriggerAtMs: number;
    private silenceWatch: unknown = undefined;
    private stopOwnClock: (() => void) | undefined = undefined;
    private presentationWait: unknown = undefined;
    private presentationWaitOver = false;
    private capWait: unknown = undefined;
    private readonly stopWatchingPresentations: (() => void) | undefined;

    public constructor(private readonly setup: TriggeredFramesSetup) {
        this.taskYield = createTaskYield(setup.timers);
        this.capOrNone = setup.pacing.capIntervalMs === undefined ? undefined : new FrameCap(setup.pacing.capIntervalMs);
        this.lastTriggerAtMs = setup.now();
        this.stopWatchingPresentations = setup.backlog?.onPresented(this.runAfterPresentation);
        this.watchSilence(TRIGGER_SILENCE_MS);
    }

    public trigger(): void {
        if (!this.running) return;
        this.lastTriggerAtMs = this.setup.now();
        if (this.stopOwnClock !== undefined) {
            this.stopOwnClock();
            this.stopOwnClock = undefined;
            this.watchSilence(TRIGGER_SILENCE_MS);
        }
        this.waitingTriggers = Math.min(this.waitingTriggers + ONE_TRIGGER, this.setup.waitingTriggerLimit);
        this.scheduleFrame();
    }

    public stop(): void {
        this.running = false;
        this.setup.timers.clearTimeout(this.silenceWatch);
        this.stopWaiting();
        this.stopWatchingPresentations?.();
        this.stopOwnClock?.();
        this.stopOwnClock = undefined;
        this.taskYield.cancel();
    }

    private scheduleFrame(): void {
        if (this.frameScheduled || this.waitingTriggers === NO_WAITING_TRIGGERS || this.frameWaiting()) return;
        this.frameScheduled = true;
        this.taskYield.schedule(this.runFrame);
    }

    private frameWaiting(): boolean {
        return this.presentationWait !== undefined || this.capWait !== undefined;
    }

    private stopWaiting(): void {
        this.setup.timers.clearTimeout(this.presentationWait);
        this.setup.timers.clearTimeout(this.capWait);
        this.presentationWait = undefined;
        this.capWait = undefined;
        this.presentationWaitOver = false;
    }

    private readonly runFrame = (): void => {
        this.frameScheduled = false;
        if (!this.running || this.waitingTriggers === NO_WAITING_TRIGGERS || this.frameWaiting()) return;
        const timers = this.setup.timers;
        if (!this.presentationWaitOver && this.setup.backlog?.backlogged() === true) {
            this.presentationWait = timers.setTimeout(this.runWithoutPresentation, TRIGGER_SILENCE_MS);
            return;
        }
        const frameAtMs = this.setup.now(), cap = this.capOrNone;
        const capWaitMs = cap === undefined ? NO_WAIT_MS : cap.msUntilDue(frameAtMs);
        if (capWaitMs > NO_WAIT_MS) {
            this.capWait = timers.setTimeout(this.runAfterCapWait, capWaitMs);
            return;
        }
        cap?.take(frameAtMs);
        this.presentationWaitOver = false;
        this.waitingTriggers--;
        this.setup.onFrame(frameAtMs);
        if (this.running) this.scheduleFrame();
    };

    private readonly runAfterPresentation = (): void => {
        if (this.presentationWait === undefined) return;
        this.setup.timers.clearTimeout(this.presentationWait);
        this.presentationWait = undefined;
        this.scheduleFrame();
    };

    private readonly runWithoutPresentation = (): void => {
        this.presentationWait = undefined;
        this.presentationWaitOver = true;
        this.scheduleFrame();
    };

    private readonly runAfterCapWait = (): void => {
        this.capWait = undefined;
        this.scheduleFrame();
    };

    private watchSilence(delayMs: number): void {
        this.silenceWatch = this.setup.timers.setTimeout(this.checkSilence, delayMs);
    }

    private readonly checkSilence = (): void => {
        if (!this.running || this.stopOwnClock !== undefined) return;
        const silentMs = this.setup.now() - this.lastTriggerAtMs;
        if (silentMs < TRIGGER_SILENCE_MS) {
            this.watchSilence(TRIGGER_SILENCE_MS - silentMs);
            return;
        }
        this.waitingTriggers = NO_WAITING_TRIGGERS;
        this.stopWaiting();
        this.stopOwnClock = this.setup.ownClock.start(this.setup.pacing, this.setup.onFrame, this.setup.backlog);
    };
}

export function triggeredFrameScheduler(
    now: () => number,
    ownClock: FrameScheduler,
    waitingTriggerLimit: number,
    timers: TaskYieldHost = globalThis as unknown as TaskYieldHost,
): TriggeredFrameScheduler {
    let activeOrNone: TriggeredFrames | undefined;
    return {
        cappedPacing: DISPLAY_CAPPED_PACING,
        start(pacing: FramePacing, onFrame: FrameCallback, backlog?: PresentationBacklog): () => void {
            if (pacing.kind !== "display") return ownClock.start(pacing, onFrame, backlog);
            const frames = new TriggeredFrames({now, timers, ownClock, waitingTriggerLimit, pacing, onFrame, backlog});
            activeOrNone = frames;
            return () => {
                frames.stop();
                if (activeOrNone === frames) activeOrNone = undefined;
            };
        },
        trigger(): void {
            activeOrNone?.trigger();
        },
    };
}
