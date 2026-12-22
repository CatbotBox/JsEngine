import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import type {EntityManager} from "../core/entityManager";
import {World} from "../core/world";
import {FREE_RUNNING, POLLED_ONCE, POLLED_UNTIL_REMOVED} from "./runOptions";
import type {TaskRunMode} from "./runOptions";
import {startTask} from "./startTask";
import {TaskLimits} from "./taskLimits";
import {HeldTask, OtherHeldTask, settled, withTaskSystems} from "./taskTestFixtures";

const TWO_AT_ONCE = 2;
const ONE_AT_ONCE = 1;

let world: World;
let em: EntityManager;

beforeEach(() => {
    world = withTaskSystems(new World({platform: new MemoryPlatform()}));
    em = world.entityManager;
});

function started(label: string, mode: TaskRunMode = FREE_RUNNING, task: HeldTask = new HeldTask(label)): HeldTask {
    startTask(world, em, em.createEntity(label), task, mode);
    return task;
}

function statesOf(tasks: readonly HeldTask[]): string[] {
    return tasks.map(task => task.state);
}

async function resolvedAndApplied(task: HeldTask): Promise<void> {
    task.lastRun.resolve(task.label);
    await settled();
    world.stepSimulation();
}

describe("task limits", () => {
    test("with no limit set, every free running task runs at once", () => {
        const tasks = ["a", "b", "c"].map(label => started(label));
        expect(statesOf(tasks)).toEqual(["running", "running", "running"]);
    });

    test("tasks over the limit stay queued and start in the order they were started as running ones settle", async () => {
        world.resources.getOrCreate(TaskLimits).limit(HeldTask, TWO_AT_ONCE);
        const tasks = ["a", "b", "c", "d"].map(label => started(label));
        expect(statesOf(tasks)).toEqual(["running", "running", "queued", "queued"]);
        await resolvedAndApplied(tasks[1]);
        expect(statesOf(tasks)).toEqual(["running", "done", "running", "queued"]);
        await resolvedAndApplied(tasks[0]);
        expect(statesOf(tasks)).toEqual(["done", "done", "running", "running"]);
    });

    test("a limit counts only its own kind", () => {
        world.resources.getOrCreate(TaskLimits).limit(HeldTask, ONE_AT_ONCE);
        const limited = [started("a"), started("b")];
        const other = [started("c", FREE_RUNNING, new OtherHeldTask("c")), started("d", FREE_RUNNING, new OtherHeldTask("d"))];
        expect([...statesOf(limited), ...statesOf(other)]).toEqual(["running", "queued", "running", "running"]);
    });

    test("polled tasks queue behind the limit too, and the next run of a repeating task waits its turn", async () => {
        world.resources.getOrCreate(TaskLimits).limit(HeldTask, ONE_AT_ONCE);
        const repeating = started("repeating", POLLED_UNTIL_REMOVED);
        const once = started("once", POLLED_ONCE);
        world.stepSimulation();
        expect(statesOf([repeating, once])).toEqual(["running", "queued"]);
        await resolvedAndApplied(repeating);
        expect([repeating.state, repeating.runs.length, once.state]).toEqual(["done", 1, "running"]);
        await resolvedAndApplied(once);
        expect([repeating.state, repeating.runs.length, once.state]).toEqual(["running", 2, "done"]);
    });

    test("removing a running task frees its place for the next queued one", () => {
        world.resources.getOrCreate(TaskLimits).limit(HeldTask, ONE_AT_ONCE);
        const first = em.createEntity("first");
        const running = new HeldTask("first");
        startTask(world, em, first, running, FREE_RUNNING);
        const queued = started("second");
        em.destroyEntity(first);
        expect([running.lastRun.signal.aborted, queued.state]).toEqual([true, "queued"]);
        world.stepSimulation();
        expect(queued.state).toBe("running");
    });

    test("a free running task started while others of its kind wait over the limit queues behind them", async () => {
        world.resources.getOrCreate(TaskLimits).limit(HeldTask, ONE_AT_ONCE);
        const first = em.createEntity("first");
        startTask(world, em, first, new HeldTask("first"), FREE_RUNNING);
        const queued = started("queued");
        em.destroyEntity(first);
        const late = started("late");
        expect(statesOf([queued, late])).toEqual(["queued", "queued"]);
        world.stepSimulation();
        expect(statesOf([queued, late])).toEqual(["running", "queued"]);
    });

    test("a limit below one or not a whole number is refused", () => {
        const limits = world.resources.getOrCreate(TaskLimits);
        expect(() => limits.limit(HeldTask, 0)).toThrow("HeldTask needs a whole number of at least 1");
        expect(() => limits.limit(HeldTask, 1.5)).toThrow("HeldTask needs a whole number of at least 1");
    });
});
