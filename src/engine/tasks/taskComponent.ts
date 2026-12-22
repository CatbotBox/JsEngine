import {Component} from "../core/component";
import type {Entity} from "../core/entity";
import type {World} from "../core/world";
import {RunningTasks, runningTasksOf} from "./runningTasks";

export type TaskState = "queued" | "running" | "done" | "failed";

export interface TaskContext<Result> {
    readonly signal: AbortSignal;

    publish(result: Result): void;
}

export const NO_RESULTS = 0;

export abstract class TaskComponent<Result = unknown> extends Component {
    static readonly acceptsSynchronousRuns: boolean = false;

    public state: TaskState = "queued";
    public result: Result | undefined = undefined;
    public error: unknown = undefined;
    public resultNumber = NO_RESULTS;

    public abstract run(context: TaskContext<Result>): Promise<Result>;

    public finish?(world: World, result: Result): void;

    static onAdded(world: World, entity: Entity, component: TaskComponent): void {
        runningTasksOf(world).register(entity, component);
    }

    static onRemoved(world: World, entity: Entity, component: TaskComponent): void {
        world.resources.tryGet(RunningTasks)?.cancel(component);
    }
}

export function taskInProgress(taskOrNone: TaskComponent | undefined): boolean {
    return taskOrNone !== undefined && (taskOrNone.state === "queued" || taskOrNone.state === "running");
}
