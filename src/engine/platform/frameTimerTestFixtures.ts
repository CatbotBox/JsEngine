import type {FrameTimerHost} from "./timerFrameScheduler";

const TASK_DURATION_MS = 1;
const IMMEDIATE_DELAY_MS = 0;

interface FakeTask {
    readonly id: number;
    readonly run: () => void;
    readonly repeatEveryMs: number | undefined;
    dueAtMs: number;
}

export class FakeFrameTimers implements FrameTimerHost {
    private nowMs = 0;
    private nextId = 0;
    private readonly tasks = new Map<number, FakeTask>();

    public readonly now = (): number => this.nowMs;
    public readonly setTimeout = (task: () => void, delayMs: number): number => this.schedule(task, delayMs, undefined);
    public readonly clearTimeout = (handle: unknown): void => this.cancel(handle);
    public readonly setInterval = (task: () => void, intervalMs: number): number => this.schedule(task, intervalMs, intervalMs);
    public readonly clearInterval = (handle: unknown): void => this.cancel(handle);
    public readonly setImmediate = (task: () => void): number => this.schedule(task, IMMEDIATE_DELAY_MS, undefined);
    public readonly clearImmediate = (handle: unknown): void => this.cancel(handle);

    public get pendingTaskCount(): number {
        return this.tasks.size;
    }

    public runFor(durationMs: number): void {
        const endMs = this.nowMs + durationMs;
        for (let task = this.nextTaskDueBy(endMs); task !== undefined; task = this.nextTaskDueBy(endMs)) this.runTask(task);
        this.nowMs = Math.max(this.nowMs, endMs);
    }

    public runNextTask(): void {
        const task = this.nextTaskDueBy(this.nowMs);
        if (task !== undefined) this.runTask(task);
    }

    private schedule(run: () => void, delayMs: number, repeatEveryMs: number | undefined): number {
        const id = this.nextId++;
        this.tasks.set(id, {id, run, repeatEveryMs, dueAtMs: this.nowMs + delayMs});
        return id;
    }

    private cancel(handle: unknown): void {
        if (typeof handle === "number") this.tasks.delete(handle);
    }

    private nextTaskDueBy(endMs: number): FakeTask | undefined {
        let next: FakeTask | undefined;
        for (const task of this.tasks.values()) {
            if (task.dueAtMs > endMs) continue;
            if (next === undefined || task.dueAtMs < next.dueAtMs || (task.dueAtMs === next.dueAtMs && task.id < next.id)) next = task;
        }
        return next;
    }

    private runTask(task: FakeTask): void {
        this.nowMs = Math.max(this.nowMs, task.dueAtMs);
        if (task.repeatEveryMs === undefined) this.tasks.delete(task.id);
        else task.dueAtMs += task.repeatEveryMs;
        task.run();
        this.nowMs += TASK_DURATION_MS;
    }
}
