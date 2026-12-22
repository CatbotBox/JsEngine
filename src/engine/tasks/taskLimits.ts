import type {ComponentCtor} from "../core/componentType";
import {Resource} from "../core/resource";
import type {TaskComponent} from "./taskComponent";

export const NO_TASK_LIMIT = Infinity;

const FEWEST_RUNNING_TASKS = 1;

export class TaskLimits extends Resource {
    private readonly limits = new Map<ComponentCtor<TaskComponent>, number>();

    public limit(kind: ComponentCtor<TaskComponent>, maxRunning: number): this {
        if (!Number.isInteger(maxRunning) || maxRunning < FEWEST_RUNNING_TASKS) {
            throw new Error(`TaskLimits.limit: ${kind.name} needs a whole number of at least ${FEWEST_RUNNING_TASKS} running at once, not ${maxRunning}`);
        }
        this.limits.set(kind, maxRunning);
        return this;
    }

    public limitOf(kind: ComponentCtor<TaskComponent>): number {
        return this.limits.get(kind) ?? NO_TASK_LIMIT;
    }
}
