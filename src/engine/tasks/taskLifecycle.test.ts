import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {consoleMessagesDuring} from "../testing/consoleCapture";
import {ComponentType} from "../core/componentType";
import {DebugWorld} from "../core/debugWorld";
import type {Entity} from "../core/entity";
import type {EntityManager} from "../core/entityManager";
import {getOwner} from "../core/ownership";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {World} from "../core/world";
import {FREE_RUNNING, POLLED_ONCE, POLLED_UNTIL_REMOVED, RunOptions} from "./runOptions";
import {runningTasksOf} from "./runningTasks";
import {startTask, startTaskInMode} from "./startTask";
import {taskInProgress} from "./taskComponent";
import {TaskSystem} from "./taskSystem";
import {FinishThrowingTask, HeldTask, settled, ThrowingTask, withTaskSystems} from "./taskTestFixtures";
import type {FinishedResult} from "./taskTestFixtures";

let world: World;
let em: EntityManager;
let finished: FinishedResult[];
let observed: string[];
let watched: HeldTask | undefined;

class StateWatchSystem extends System {
    override updateAfter(): readonly SystemCtor<System>[] {
        return [TaskSystem];
    }

    public onUpdate(): void {
        if (watched !== undefined) observed.push(watched.state);
    }
}

beforeEach(() => {
    world = withTaskSystems(new World({platform: new MemoryPlatform()}));
    em = world.entityManager;
    finished = [];
    observed = [];
    watched = undefined;
});

function started(label: string, mode = POLLED_ONCE): {entity: Entity, task: HeldTask} {
    const entity = em.createEntity(label);
    const task = new HeldTask(label, finished);
    startTask(world, em, entity, task, mode);
    return {entity, task};
}

describe("starting a task", () => {
    test("a polled task runs at the next task update and its result is applied at the start of the tick after it settles", async () => {
        const {task} = started("polled");
        expect([task.state, task.runs.length]).toEqual(["queued", 0]);
        world.stepSimulation();
        expect([task.state, task.runs.length]).toEqual(["running", 1]);
        task.lastRun.resolve("value");
        await settled();
        expect([task.state, task.result, finished]).toEqual(["running", undefined, []]);
        world.stepSimulation();
        expect([task.state, task.result, task.resultNumber, task.error]).toEqual(["done", "value", 1, undefined]);
        expect(finished).toEqual([{label: "polled", result: "value"}]);
    });

    test("a free running task runs as soon as it is added", () => {
        const {task} = started("free", FREE_RUNNING);
        expect([task.state, task.runs.length]).toEqual(["running", 1]);
    });

    test("every system of a tick sees the applied result, and a run settled during an update is applied only at the next tick", async () => {
        world.createSystemNow(StateWatchSystem);
        const {task} = started("watched");
        watched = task;
        world.stepSimulation();
        task.lastRun.resolve("first");
        await settled();
        world.stepSimulation();
        expect(observed).toEqual(["running", "done"]);
    });

    test("results that settle out of order are applied in the order their tasks started", async () => {
        const first = started("first").task, second = started("second").task;
        world.stepSimulation();
        second.lastRun.resolve("b");
        await settled();
        first.lastRun.resolve("a");
        await settled();
        world.stepSimulation();
        expect(finished.map(entry => entry.label)).toEqual(["first", "second"]);
    });

    test("applying a result marks the task changed for change filters", async () => {
        const {entity, task} = started("tracked");
        world.stepSimulation();
        const column = getOwner(world, entity)!.getColumn(ComponentType.of(HeldTask))!;
        const before = column.lastChangeStamp;
        world.changeStamps.advance();
        task.lastRun.resolve("changed");
        await settled();
        world.stepSimulation();
        expect(column.lastChangeStamp).toBeGreaterThan(before);
    });

    test("taskInProgress is true while queued or running and false once settled or absent", async () => {
        const {task} = started("progress");
        const seen = [taskInProgress(task)];
        world.stepSimulation();
        seen.push(taskInProgress(task));
        task.lastRun.resolve("done");
        await settled();
        world.stepSimulation();
        seen.push(taskInProgress(task), taskInProgress(undefined));
        expect(seen).toEqual([true, true, false, false]);
    });

    test("startTask throws in a world with no TaskSystem", () => {
        const bare = new World({platform: new MemoryPlatform()});
        const entity = bare.entityManager.createEntity("bare");
        expect(() => startTask(bare, bare.entityManager, entity, new HeldTask("bare"), POLLED_ONCE)).toThrow("this world has no TaskSystem");
    });
});

describe("failures", () => {
    test("a run that throws or rejects fails the task, is reported once with the task kind and entity, and the world keeps running", async () => {
        const debug = withTaskSystems(new DebugWorld({platform: new MemoryPlatform()}));
        const stopped: unknown[] = [];
        debug.onStopped.add(event => stopped.push(event.error));
        const thrower = debug.entityManager.createEntity("thrower"), rejecter = debug.entityManager.createEntity("rejecter");
        const thrown = new ThrowingTask(new Error("thrown at once")), rejected = new HeldTask("rejecter");
        startTask(debug, debug.entityManager, thrower, thrown, FREE_RUNNING);
        startTask(debug, debug.entityManager, rejecter, rejected, FREE_RUNNING);
        rejected.lastRun.reject(new Error("rejected later"));
        await settled();
        const errors = consoleMessagesDuring("error", () => debug.stepSimulation());
        consoleMessagesDuring("error", () => debug.stepSimulation());
        expect([thrown.state, (thrown.error as Error).message, rejected.state, (rejected.error as Error).message]).toEqual(["failed", "thrown at once", "failed", "rejected later"]);
        expect(errors.length).toBe(2);
        expect(errors[0].startsWith(`ThrowingTask on "thrower" (entity ${thrower}) failed`)).toBe(true);
        expect(errors[1].startsWith(`HeldTask on "rejecter" (entity ${rejecter}) failed`)).toBe(true);
        expect(stopped).toEqual([]);
    });

    test("a finish that throws fails the task", async () => {
        const entity = em.createEntity("finisher");
        const task = new FinishThrowingTask(new Error("finish broke"));
        startTask(world, em, entity, task, FREE_RUNNING);
        await settled();
        const errors = consoleMessagesDuring("error", () => world.stepSimulation());
        expect([task.state, task.result, (task.error as Error).message, errors.length]).toEqual(["failed", "ran", "finish broke", 1]);
    });

    test("a task whose RunOptions is synchronous, or that has no RunOptions, fails without running", () => {
        const synchronous = new HeldTask("synchronous"), unscheduled = new HeldTask("unscheduled");
        em.createEntity("synchronous", [new RunOptions({kind: "synchronous", repeat: "once"}), synchronous]);
        em.createEntity("unscheduled", [unscheduled]);
        const errors = consoleMessagesDuring("error", () => world.stepSimulation());
        expect([synchronous.state, unscheduled.state, synchronous.runs.length, unscheduled.runs.length]).toEqual(["failed", "failed", 0, 0]);
        expect((synchronous.error as Error).message.includes("cannot run synchronously")).toBe(true);
        expect((unscheduled.error as Error).message.includes("has no RunOptions")).toBe(true);
        expect(errors.length).toBe(2);
    });

    test("a task class that accepts synchronous runs starts at the next update, as a polled one does", () => {
        class SteppedTask extends HeldTask {
            static override readonly acceptsSynchronousRuns = true;
        }
        const stepped = new SteppedTask("stepped");
        startTaskInMode(world, em, em.createEntity("stepped"), stepped, {kind: "synchronous", repeat: "once"});
        expect([stepped.state, stepped.runs.length]).toEqual(["queued", 0]);
        world.stepSimulation();
        expect([stepped.state, stepped.runs.length]).toEqual(["running", 1]);
    });
});

describe("tasks that repeat or never finish", () => {
    test("a polled task that repeats starts its next run in the update that applies its result, never two at once", async () => {
        const {task} = started("repeating", POLLED_UNTIL_REMOVED);
        world.stepSimulation();
        world.stepSimulation();
        expect(task.runs.length).toBe(1);
        task.lastRun.resolve("one");
        await settled();
        world.stepSimulation();
        expect([task.runs.length, task.state, task.result, task.resultNumber]).toEqual([2, "running", "one", 1]);
        world.stepSimulation();
        expect(task.runs.length).toBe(2);
        expect(finished.map(entry => entry.result)).toEqual(["one"]);
    });

    test("a repeating task keeps repeating after a failure", async () => {
        const {task} = started("flaky", POLLED_UNTIL_REMOVED);
        world.stepSimulation();
        task.lastRun.reject(new Error("flaked"));
        await settled();
        consoleMessagesDuring("error", () => world.stepSimulation());
        expect([task.runs.length, task.state, (task.error as Error).message]).toEqual([2, "running", "flaked"]);
        task.lastRun.resolve("recovered");
        await settled();
        world.stepSimulation();
        expect([task.result, task.error]).toEqual(["recovered", undefined]);
    });

    test("a task that never finishes publishes results: the newest is kept, each applied one is counted, and finish does not run", async () => {
        const {task} = started("publisher", FREE_RUNNING);
        const run = task.lastRun;
        run.context.publish("a");
        run.context.publish("b");
        await settled();
        world.stepSimulation();
        expect([task.state, task.result, task.resultNumber]).toEqual(["running", "b", 1]);
        run.context.publish("c");
        world.stepSimulation();
        expect([task.state, task.result, task.resultNumber, finished]).toEqual(["running", "c", 2, []]);
    });

    test("a publish after the run settled is ignored", async () => {
        const {task} = started("late publisher", FREE_RUNNING);
        const run = task.lastRun;
        run.resolve("final");
        await settled();
        run.context.publish("too late");
        world.stepSimulation();
        world.stepSimulation();
        expect([task.state, task.result, task.resultNumber]).toEqual(["done", "final", 1]);
    });

    test("runsInFlight counts the runs that started and have not settled, leaving out queued and cancelled tasks", async () => {
        const tasks = runningTasksOf(world);
        const queued = started("queued");
        const settling = started("settling", FREE_RUNNING);
        const removed = started("removed", FREE_RUNNING);
        expect(tasks.runsInFlight).toBe(2);
        em.removeComponent(removed.entity, ComponentType.of(HeldTask));
        expect(tasks.runsInFlight).toBe(1);
        settling.task.lastRun.resolve("done");
        await settled();
        expect(tasks.runsInFlight).toBe(0);
        world.stepSimulation();
        expect([tasks.runsInFlight, queued.task.state]).toEqual([1, "running"]);
    });
});
