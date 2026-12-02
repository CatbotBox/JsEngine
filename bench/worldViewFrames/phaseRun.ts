import {FrameClock} from "./frameClock";
import type {TickMeasured} from "./frameClock";
import {createFrameTarget, releaseSentFrame} from "./frameTargets";
import type {FrameTarget} from "./frameTargets";
import type {GpuDrawTiming} from "./gpuFrameTarget";
import {drawSchedule, expectedFrames, scheduleFromNow, wallClockMs} from "./phases";
import type {FrameSchedule, Phase} from "./phases";
import type {SenderMessage, SenderRequest, SentFrame} from "./protocol";
import {requestFromSender} from "./senderRequest";
import {summarize} from "./stats";
import type {PhaseResult, SenderReport} from "./stats";

const SENDER_WORKER_URL = "sender.worker.js";

interface PendingFrame {
    readonly sent: SentFrame;
    readonly measured: TickMeasured;
}

export class PhaseRun {
    private readonly sender = new Worker(SENDER_WORKER_URL, {type: "module"});
    private readonly deliveryMs: number[] = [];
    private readonly drawMs: number[] = [];
    private readonly gpuDoneMs: number[] = [];
    private readonly gpuBusyMs: number[] = [];
    private readonly gpuWork: Promise<void>[] = [];
    private pending: PendingFrame | undefined;
    private shownFrames = 0;
    private superseded = 0;

    public constructor(private readonly phase: Phase, private readonly canvas: OffscreenCanvas, private readonly warmupSeconds: number, private readonly seconds: number) {
    }

    public async run(): Promise<PhaseResult> {
        try {
            const target = await createFrameTarget(this.phase, this.canvas);
            try {
                await requestFromSender(this.sender, {type: "prepare", phase: this.phase}, "ready");
                const schedule = scheduleFromNow(this.warmupSeconds, this.seconds);
                this.sender.addEventListener("message", (event: MessageEvent<SenderMessage>) => this.receive(event.data, schedule));
                this.sender.postMessage({type: "start", schedule} satisfies SenderRequest);
                const uiMissedTicks = await new Promise<number>(resolve => {
                    const clock = new FrameClock(drawSchedule(schedule), measured => this.draw(target, measured), () => resolve(clock.missedTicks));
                    clock.start();
                });
                if (this.pending !== undefined) this.acknowledge(this.pending.sent);
                await Promise.all(this.gpuWork);
                const {report} = await requestFromSender(this.sender, {type: "finish"}, "report");
                return this.result(schedule, uiMissedTicks, report);
            } finally {
                target.dispose();
            }
        } finally {
            this.sender.terminate();
        }
    }

    private result(schedule: FrameSchedule, uiMissedTicks: number, report: SenderReport): PhaseResult {
        return {
            phase: this.phase, post: report.post, delivery: summarize(this.deliveryMs), draw: summarize(this.drawMs), gpuDone: summarize(this.gpuDoneMs), gpuBusy: summarize(this.gpuBusyMs),
            expectedFrames: expectedFrames(schedule), shownFrames: this.shownFrames, superseded: this.superseded, backlogged: report.backlogged,
            uiMissedTicks, nestedMissedTicks: report.missedTicks,
        };
    }

    private receive(message: SenderMessage, schedule: FrameSchedule): void {
        if (message.type !== "frame") return;
        const measured: TickMeasured = message.sentAtMs >= schedule.measureFromMs ? "measured" : "warmup";
        if (measured === "measured") this.deliveryMs.push(wallClockMs() - message.sentAtMs);
        if (this.pending !== undefined) {
            if (measured === "measured") this.superseded++;
            this.acknowledge(this.pending.sent);
        }
        this.pending = {sent: message.sent, measured};
    }

    private draw(target: FrameTarget, tick: TickMeasured): void {
        const pending = this.pending;
        if (pending === undefined) return;
        this.pending = undefined;
        const startedMs = performance.now();
        const gpuWork = target.drawReturningGpuTiming(pending.sent);
        const drawnMs = performance.now() - startedMs;
        this.acknowledge(pending.sent);
        if (tick !== "measured" || pending.measured !== "measured") return;
        this.drawMs.push(drawnMs);
        this.shownFrames++;
        if (gpuWork !== undefined) this.gpuWork.push(gpuWork.then(timing => this.gpuDone(startedMs, timing)));
    }

    private gpuDone(startedMs: number, timing: GpuDrawTiming): void {
        this.gpuDoneMs.push(timing.doneAtMs - startedMs);
        if (timing.busyMsOrUndefined !== undefined) this.gpuBusyMs.push(timing.busyMsOrUndefined);
    }

    private acknowledge(sent: SentFrame): void {
        const returnedBufferOrUndefined = releaseSentFrame(sent, this.phase);
        this.sender.postMessage({type: "ack", returnedBufferOrUndefined} satisfies SenderRequest, returnedBufferOrUndefined === undefined ? [] : [returnedBufferOrUndefined]);
    }
}
