import type {Entity} from "../core/entity";
import {entityLabel} from "../core/entityLabel";
import {ComponentType} from "../core/componentType";
import type {ComponentCtor} from "../core/componentType";
import {getOwner} from "../core/ownership";
import {Resource} from "../core/resource";
import type {World} from "../core/world";
import {NO_RUN_CREDITS, RunOptions, runCreditsOf, runRepeatOf, UNLIMITED_RUN_CREDITS} from "./runOptions";
import type {RunMode, RunRepeat} from "./runOptions";
import type {TaskComponent, TaskContext} from "./taskComponent";
import {NO_TASK_LIMIT, TaskLimits} from "./taskLimits";

type Settlement =
    | {readonly kind: "finished", readonly result: unknown}
    | {readonly kind: "failed", readonly error: unknown};

const NO_RUN = 0;
const NO_SEQUENCE = 0;
const NONE_RUNNING = 0;
const ONE_RUN = 1;

class RegisteredTask {
    public lastRun = NO_RUN;
    public activeRun = NO_RUN;
    public controller: AbortController | undefined = undefined;
    public publishedOrNone: {readonly result: unknown} | undefined = undefined;
    public settlementOrNone: Settlement | undefined = undefined;
    public inInbox = false;
    public cancelled = false;

    public constructor(
        public readonly sequence: number,
        public readonly entity: Entity,
        public readonly task: TaskComponent,
        public readonly type: ComponentType<TaskComponent>,
        public readonly repeat: RunRepeat,
    ) {
    }
}

function bySequence(a: RegisteredTask, b: RegisteredTask): number {
    return a.sequence - b.sequence;
}

function rejectionOf(type: ComponentType<TaskComponent>, modeOrNone: RunMode | undefined): Error | undefined {
    if (modeOrNone === undefined) return new Error(`${type.ctor.name} has no RunOptions on its entity: start it with startTask`);
    const taskClass = type.ctor as unknown as typeof TaskComponent;
    if (runCreditsOf(modeOrNone) === NO_RUN_CREDITS && !taskClass.acceptsSynchronousRuns) {
        return new Error(`${type.ctor.name} cannot run synchronously: a task waits for a promise, so start it freeRunning or polled`);
    }
    return undefined;
}

export class RunningTasks extends Resource {
    private readonly registered = new Map<TaskComponent, RegisteredTask>();
    private inbox: RegisteredTask[] = [];
    private waiting: RegisteredTask[] = [];
    private overLimit: RegisteredTask[] = [];
    private readonly runningByKind = new Map<ComponentType<TaskComponent>, number>();
    private lastSequence = NO_SEQUENCE;

    public constructor(private readonly world: World) {
        super();
        if (world === undefined) throw new Error("RunningTasks belongs to one world: get it with runningTasksOf(world)");
        world.onStopped.add(() => this.cancelAll());
    }

    public get registeredCount(): number {
        return this.registered.size;
    }

    public get runsInFlight(): number {
        let inFlight = 0;
        for (const registration of this.registered.values()) if (registration.activeRun !== NO_RUN) inFlight++;
        return inFlight;
    }

    public register(entity: Entity, task: TaskComponent): void {
        const type = ComponentType.of(task.constructor as ComponentCtor<TaskComponent>);
        const modeOrNone = this.runModeOf(entity);
        const rejection = rejectionOf(type, modeOrNone);
        const registration = new RegisteredTask(++this.lastSequence, entity, task, type, rejection === undefined ? runRepeatOf(modeOrNone!) : "once");
        this.registered.set(task, registration);
        if (rejection !== undefined) this.settle(registration, NO_RUN, {kind: "failed", error: rejection});
        else if (runCreditsOf(modeOrNone!) === UNLIMITED_RUN_CREDITS && this.canStartAtOnce(registration)) this.startRun(registration);
        else this.waiting.push(registration);
    }

    public cancel(task: TaskComponent): void {
        const registration = this.registered.get(task);
        if (registration === undefined) return;
        this.registered.delete(task);
        registration.cancelled = true;
        registration.controller?.abort();
        registration.controller = undefined;
        if (registration.activeRun === NO_RUN) return;
        registration.activeRun = NO_RUN;
        this.countRuns(registration, -ONE_RUN);
        if (this.overLimit.length > 0) this.world.wake();
    }

    public removeEvery(): void {
        const entityManager = this.world.entityManager;
        const owners = new Set<Entity>();
        for (const registration of [...this.registered.values()]) {
            owners.add(registration.entity);
            if (this.ownerHolds(registration)) entityManager.removeComponent(registration.entity, registration.type);
            else this.cancel(registration.task);
        }
        for (const owner of owners) if (entityManager.exists(owner)) entityManager.removeComponent(owner, RunOptions);
    }

    public update(): void {
        this.applySettled();
        this.startWaiting();
    }

    private cancelAll(): void {
        for (const task of [...this.registered.keys()]) this.cancel(task);
        this.inbox = [];
        this.waiting = [];
        this.overLimit = [];
        this.runningByKind.clear();
    }

    private runModeOf(entity: Entity): RunMode | undefined {
        const archetype = getOwner(this.world, entity);
        const column = archetype?.getColumn(ComponentType.of(RunOptions));
        const row = archetype?.getIndexOfEntity(entity);
        return column === undefined || row === undefined ? undefined : (column.get(row) as RunOptions).mode;
    }

    private ownerHolds(registration: RegisteredTask): boolean {
        const archetype = getOwner(this.world, registration.entity);
        const column = archetype?.getColumn(registration.type);
        const row = archetype?.getIndexOfEntity(registration.entity);
        return column !== undefined && row !== undefined && column.get(row) === registration.task;
    }

    private markChanged(registration: RegisteredTask): void {
        const archetype = getOwner(this.world, registration.entity);
        const column = archetype?.getColumn(registration.type);
        const row = archetype?.getIndexOfEntity(registration.entity);
        if (column !== undefined && row !== undefined) column.markBlockAt(row, archetype!.changeStamps.current);
    }

    private applySettled(): void {
        if (this.inbox.length === 0) return;
        const settled = this.inbox;
        this.inbox = [];
        settled.sort(bySequence);
        for (const registration of settled) {
            registration.inInbox = false;
            if (registration.cancelled) continue;
            if (this.ownerHolds(registration)) this.apply(registration);
            else this.cancel(registration.task);
        }
    }

    private apply(registration: RegisteredTask): void {
        const publishedOrNone = registration.publishedOrNone, settlementOrNone = registration.settlementOrNone;
        registration.publishedOrNone = undefined;
        registration.settlementOrNone = undefined;
        if (settlementOrNone === undefined) {
            if (publishedOrNone !== undefined) this.writePublished(registration, publishedOrNone.result);
            return;
        }
        registration.controller = undefined;
        if (settlementOrNone.kind === "finished") this.finish(registration, settlementOrNone.result);
        else this.fail(registration, settlementOrNone.error);
        if (registration.repeat === "untilRemoved" && !registration.cancelled) this.waiting.push(registration);
    }

    private writePublished(registration: RegisteredTask, result: unknown): void {
        this.markChanged(registration);
        const task = registration.task;
        task.result = result;
        task.resultNumber++;
    }

    private finish(registration: RegisteredTask, result: unknown): void {
        this.markChanged(registration);
        const task = registration.task;
        task.state = "done";
        task.result = result;
        task.error = undefined;
        task.resultNumber++;
        if (task.finish === undefined) return;
        try {
            task.finish(this.world, result);
        } catch (error) {
            this.fail(registration, error);
        }
    }

    private fail(registration: RegisteredTask, error: unknown): void {
        this.markChanged(registration);
        const task = registration.task;
        task.state = "failed";
        task.error = error;
        console.error(`${registration.type.ctor.name} on ${entityLabel(this.world, registration.entity)} failed`, error);
    }

    private startWaiting(): void {
        if (this.waiting.length === 0 && this.overLimit.length === 0) return;
        const starting = [...this.overLimit, ...this.waiting.sort(bySequence)];
        this.waiting = [];
        this.overLimit = [];
        for (const registration of starting) {
            if (registration.cancelled) continue;
            if (this.hasRoomFor(registration)) this.startRun(registration);
            else this.overLimit.push(registration);
        }
    }

    private limitOf(registration: RegisteredTask): number {
        return this.world.resources.tryGet(TaskLimits)?.limitOf(registration.type.ctor) ?? NO_TASK_LIMIT;
    }

    private hasRoomFor(registration: RegisteredTask): boolean {
        return (this.runningByKind.get(registration.type) ?? NONE_RUNNING) < this.limitOf(registration);
    }

    private canStartAtOnce(registration: RegisteredTask): boolean {
        if (this.limitOf(registration) === NO_TASK_LIMIT) return true;
        const sameKind = (waiting: RegisteredTask) => waiting.type === registration.type;
        return this.hasRoomFor(registration) && !this.overLimit.some(sameKind) && !this.waiting.some(sameKind);
    }

    private countRuns(registration: RegisteredTask, change: number): void {
        this.runningByKind.set(registration.type, (this.runningByKind.get(registration.type) ?? NONE_RUNNING) + change);
    }

    private startRun(registration: RegisteredTask): void {
        const run = ++registration.lastRun;
        const controller = new AbortController();
        registration.activeRun = run;
        registration.controller = controller;
        this.countRuns(registration, ONE_RUN);
        this.markChanged(registration);
        registration.task.state = "running";
        const context: TaskContext<unknown> = {
            signal: controller.signal,
            publish: result => this.publish(registration, run, result),
        };
        let running: Promise<unknown>;
        try {
            running = Promise.resolve(registration.task.run(context));
        } catch (error) {
            running = Promise.reject(error);
        }
        running.then(
            result => this.settle(registration, run, {kind: "finished", result}),
            error => this.settle(registration, run, {kind: "failed", error}),
        );
    }

    private publish(registration: RegisteredTask, run: number, result: unknown): void {
        if (registration.cancelled || registration.activeRun !== run) return;
        registration.publishedOrNone = {result};
        this.enqueue(registration);
    }

    private settle(registration: RegisteredTask, run: number, settlement: Settlement): void {
        if (registration.cancelled || registration.activeRun !== run) return;
        registration.activeRun = NO_RUN;
        if (run !== NO_RUN) this.countRuns(registration, -ONE_RUN);
        registration.settlementOrNone = settlement;
        this.enqueue(registration);
    }

    private enqueue(registration: RegisteredTask): void {
        if (!registration.inInbox) {
            registration.inInbox = true;
            this.inbox.push(registration);
        }
        this.world.wake();
    }
}

export function runningTasksOf(world: World): RunningTasks {
    return world.resources.tryGet(RunningTasks) ?? world.resources.insert(new RunningTasks(world));
}

export function removeEveryTask(world: World): void {
    world.resources.tryGet(RunningTasks)?.removeEvery();
}
