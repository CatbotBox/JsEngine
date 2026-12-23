import type {World} from "../core/world";
import {TaskComponent} from "../tasks/taskComponent";
import type {TaskContext} from "../tasks/taskComponent";
import type {HostedChild, HostedWorker} from "./hostedWorld";
import {ChildClock, SameWorkerFrames} from "./sameWorkerFrames";

export interface HostedWorldFrame {
    readonly frameNumber: number;
    readonly arrivedAtMs: number;
}

const NO_FRAMES = 0;
export const UNLIMITED_FRAMES = Infinity;
const ONCE: AddEventListenerOptions = {once: true};

function nothingToStop(): void {
}

function hostedWorkerRun(worker: HostedWorker, context: TaskContext<HostedWorldFrame>, now: () => number): Promise<HostedWorldFrame> {
    return new Promise<HostedWorldFrame>((_resolve, reject) => {
        let frameNumber = NO_FRAMES;
        let stopFrames = nothingToStop, stopFailures = nothingToStop;
        const stopListening = (): void => {
            stopFrames();
            stopFailures();
        };
        context.signal.addEventListener("abort", () => {
            stopListening();
            worker.stop();
        }, ONCE);
        stopFrames = worker.onFrame(() => context.publish({frameNumber: ++frameNumber, arrivedAtMs: now()}));
        stopFailures = worker.onFailed(error => {
            stopListening();
            reject(error);
        });
    });
}

function sameWorkerRun(world: World, clock: ChildClock, context: TaskContext<HostedWorldFrame>, now: () => number, started: (frames: SameWorkerFrames) => void): Promise<HostedWorldFrame> {
    return new Promise<HostedWorldFrame>((_resolve, reject) => {
        let frameNumber = NO_FRAMES, stopped = false;
        const stopChild = (errorOrNone: unknown): void => {
            if (stopped) return;
            stopped = true;
            frames.stop();
            world.stop(errorOrNone);
        };
        const frames = new SameWorkerFrames(world, clock, {
            frameFinished: () => context.publish({frameNumber: ++frameNumber, arrivedAtMs: now()}),
            failed: error => {
                stopChild(error);
                reject(error);
            },
        });
        context.signal.addEventListener("abort", () => stopChild(undefined), ONCE);
        started(frames);
        frames.start();
    });
}

export class HostedWorldTask extends TaskComponent<HostedWorldFrame> {
    static override readonly acceptsSynchronousRuns = true;

    private _framesOrNone: SameWorkerFrames | undefined = undefined;
    private _framesAllowed = UNLIMITED_FRAMES;

    public constructor(public readonly child: HostedChild, private readonly now: () => number, private readonly clock: ChildClock = ChildClock.Own) {
        super();
    }

    public run(context: TaskContext<HostedWorldFrame>): Promise<HostedWorldFrame> {
        const child = this.child;
        if (child.placement === "ownWorker") return hostedWorkerRun(child.worker, context, this.now);
        return sameWorkerRun(child.world, this.clock, context, this.now, frames => {
            this._framesOrNone = frames;
        });
    }

    public allowFrames(count: number): void {
        this._framesAllowed = count;
    }

    public runFrame(): void {
        if (this._framesAllowed <= NO_FRAMES) return;
        this._framesAllowed--;
        this._framesOrNone?.runFrame();
    }
}
