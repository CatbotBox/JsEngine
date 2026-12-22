import {TaskComponent} from "../tasks/taskComponent";
import type {TaskContext} from "../tasks/taskComponent";
import type {HostedChild, HostedWorker} from "./hostedWorld";

export interface HostedWorldFrame {
    readonly frameNumber: number;
    readonly arrivedAtMs: number;
}

const NO_FRAMES = 0;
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

export class HostedWorldTask extends TaskComponent<HostedWorldFrame> {
    public constructor(public readonly child: HostedChild, private readonly now: () => number) {
        super();
    }

    public run(context: TaskContext<HostedWorldFrame>): Promise<HostedWorldFrame> {
        return hostedWorkerRun(this.child.worker, context, this.now);
    }
}
