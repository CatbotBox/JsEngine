import {createSystems} from "../core/createSystems";
import type {Entity} from "../core/entity";
import type {World} from "../core/world";
import {TaskComponent} from "./taskComponent";
import type {TaskContext} from "./taskComponent";
import {TASK_SYSTEMS} from "./taskSystems";

export interface HeldRun {
    readonly signal: AbortSignal;
    readonly context: TaskContext<string>;

    resolve(result: string): void;

    reject(error: unknown): void;
}

export interface FinishedResult {
    readonly label: string;
    readonly result: string;
}

export class HeldTask extends TaskComponent<string> {
    public readonly runs: HeldRun[] = [];

    public constructor(public readonly label: string, private readonly finished: FinishedResult[] = []) {
        super();
    }

    public run(context: TaskContext<string>): Promise<string> {
        return new Promise<string>((resolve, reject) => this.runs.push({signal: context.signal, context, resolve, reject}));
    }

    public override finish(world: World, result: string): void {
        this.finished.push({label: this.label, result});
    }

    public get lastRun(): HeldRun {
        return this.runs[this.runs.length - 1];
    }
}

export class OtherHeldTask extends HeldTask {
}

export class ThrowingTask extends TaskComponent<string> {
    public constructor(private readonly failure: Error) {
        super();
    }

    public run(): Promise<string> {
        throw this.failure;
    }
}

export class FinishThrowingTask extends TaskComponent<string> {
    public constructor(private readonly failure: Error) {
        super();
    }

    public run(): Promise<string> {
        return Promise.resolve("ran");
    }

    public override finish(): void {
        throw this.failure;
    }
}

export class SelfDeletingTask extends HeldTask {
    public constructor(private readonly owner: () => Entity, finished: FinishedResult[]) {
        super("self deleting", finished);
    }

    public override finish(world: World, result: string): void {
        super.finish(world, result);
        world.entityManager.destroyEntity(this.owner());
    }
}

export function withTaskSystems<W extends World>(world: W): W {
    createSystems(world, TASK_SYSTEMS);
    return world;
}

export function settled(): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, 0));
}
