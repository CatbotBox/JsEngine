import {FrameRunner} from "../core/frameRunner";
import type {World} from "../core/world";
import type {FrameCallback, FramePacing, FrameScheduler, PresentationBacklog} from "../platform/platform";
import {timerFrameScheduler} from "../platform/timerFrameScheduler";

export enum ChildClock {
    Own = "own",
    ParentFrames = "parentFrames",
}

export interface SameWorkerFrameEvents {
    frameFinished(): void;
    failed(error: unknown): void;
}

class ParentFrameScheduler implements FrameScheduler {
    private onFrameOrNone: FrameCallback | undefined = undefined;

    public start(_pacing: FramePacing, onFrame: FrameCallback): () => void {
        this.onFrameOrNone = onFrame;
        return () => {
            if (this.onFrameOrNone === onFrame) this.onFrameOrNone = undefined;
        };
    }

    public runFrame(frameTimeMs: number): void {
        this.onFrameOrNone?.(frameTimeMs);
    }
}

function reportingFailures(scheduler: FrameScheduler, failed: (error: unknown) => void): FrameScheduler {
    return {
        ...(scheduler.cappedPacing === undefined ? {} : {cappedPacing: scheduler.cappedPacing}),
        start: (pacing: FramePacing, onFrame: FrameCallback, backlog?: PresentationBacklog) => scheduler.start(pacing, frameTimeMs => {
            try {
                onFrame(frameTimeMs);
            } catch (error) {
                failed(error);
            }
        }, backlog),
    };
}

export class SameWorkerFrames {
    private readonly parentFrames = new ParentFrameScheduler();
    private readonly runner: FrameRunner;

    public constructor(private readonly world: World, clock: ChildClock, events: SameWorkerFrameEvents) {
        const now = (): number => world.platform.now();
        const scheduler = clock === ChildClock.ParentFrames ? this.parentFrames : world.platform.frameScheduler ?? timerFrameScheduler(now);
        this.runner = new FrameRunner({
            now,
            scheduler: reportingFailures(scheduler, error => events.failed(error)),
            barriers: world.presentationBarriers,
            presentationBacklog: world.presenterBacklogs,
            loopTiming: () => world.loopTiming,
            simulate: tickDeltaMs => world.stepSimulation(tickDeltaMs),
            present: (frameDeltaMs, tickAlpha) => world.renderFrame(frameDeltaMs, tickAlpha),
            finishFrame: () => events.frameFinished(),
        });
    }

    public start(): void {
        this.runner.start();
    }

    public runFrame(): void {
        this.parentFrames.runFrame(this.world.platform.now());
    }

    public stop(): void {
        this.runner.stop();
    }
}
