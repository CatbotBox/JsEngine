import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {Component} from "../core/component";
import type {Entity} from "../core/entity";
import {EntityCommandBuffer} from "../core/entityCommandBuffer";
import type {EntityManager} from "../core/entityManager";
import {EntityQuery} from "../core/entityQuery";
import {World} from "../core/world";
import {FREE_RUNNING, POLLED_ONCE, POLLED_UNTIL_REMOVED, RunOptions} from "./runOptions";
import {removeEveryTask, runningTasksOf} from "./runningTasks";
import {startTask, worldTaskEntityOf} from "./startTask";
import {HeldTask, OtherHeldTask, SelfDeletingTask, settled, withTaskSystems} from "./taskTestFixtures";
import type {FinishedResult} from "./taskTestFixtures";

let world: World;
let em: EntityManager;
let finished: FinishedResult[];

class Doomed extends Component {
}

beforeEach(() => {
    world = withTaskSystems(new World({platform: new MemoryPlatform()}));
    em = world.entityManager;
    finished = [];
});

function runningTask(label: string, entity: Entity = em.createEntity(label), mode = FREE_RUNNING): HeldTask {
    const task = new HeldTask(label, finished);
    startTask(world, em, entity, task, mode);
    return task;
}

async function settledAndApplied(task: HeldTask, result: string): Promise<void> {
    task.lastRun.resolve(result);
    await settled();
    world.stepSimulation();
}

describe("cancelling a task with its entity", () => {
    test("deleting the entity aborts the run and drops its late result", async () => {
        const entity = em.createEntity("deleted");
        const task = runningTask("deleted", entity);
        em.destroyEntity(entity);
        expect(task.lastRun.signal.aborted).toBe(true);
        await settledAndApplied(task, "late");
        expect([task.state, finished, runningTasksOf(world).registeredCount]).toEqual(["running", [], 0]);
    });

    test("an entity that reuses a deleted one's slot does not pick up its old result", async () => {
        const first = em.createEntity("first");
        const old = runningTask("old", first);
        em.destroyEntity(first);
        const second = em.createEntity("second");
        const fresh = runningTask("fresh", second);
        await settledAndApplied(old, "stale");
        expect([fresh.state, fresh.result, finished]).toEqual(["running", undefined, []]);
    });

    const leavingPaths: readonly {readonly path: string, readonly leave: (entity: Entity) => void}[] = [
        {path: "removing the component", leave: entity => em.removeComponent(entity, HeldTask)},
        {path: "replacing it with another task of the same kind", leave: entity => startTask(world, em, entity, new HeldTask("replacement"), POLLED_ONCE)},
        {path: "a bulk delete", leave: () => em.destroyQuery(new EntityQuery(world, [Doomed]))},
        {
            path: "a command buffer removing it", leave: entity => {
                const buffer = new EntityCommandBuffer();
                buffer.removeComponent(entity, HeldTask);
                buffer.playback(em);
            },
        },
        {
            path: "a command buffer deleting the entity", leave: entity => {
                const buffer = new EntityCommandBuffer();
                buffer.destroyEntity(entity);
                buffer.playback(em);
            },
        },
    ];

    for (const {path, leave} of leavingPaths) {
        test(`${path} cancels the task`, async () => {
            const entity = em.createEntity("leaving", [new Doomed()]);
            const task = runningTask("leaving", entity);
            leave(entity);
            expect(task.lastRun.signal.aborted).toBe(true);
            await settledAndApplied(task, "late");
            expect(finished).toEqual([]);
        });
    }

    test("a task recorded in a command buffer starts when the buffer plays back, not when it is recorded", () => {
        const entity = em.createEntity("buffered");
        const buffer = new EntityCommandBuffer();
        const task = new HeldTask("buffered");
        startTask(world, buffer, entity, task, FREE_RUNNING);
        expect(task.runs.length).toBe(0);
        buffer.playback(em);
        expect([task.runs.length, em.hasComponent(entity, RunOptions)]).toEqual([1, true]);
    });

    test("a task whose entity is deleted before the buffer that added it plays back never runs", () => {
        const entity = em.createEntity("gone first");
        const buffer = new EntityCommandBuffer();
        const freeRunning = new HeldTask("free"), polled = new OtherHeldTask("polled");
        startTask(world, buffer, entity, freeRunning, FREE_RUNNING);
        startTask(world, buffer, entity, polled, POLLED_ONCE);
        em.destroyEntity(entity);
        buffer.playback(em);
        world.stepSimulation();
        expect([freeRunning.runs.length, polled.runs.length, runningTasksOf(world).registeredCount]).toEqual([0, 0, 0]);
    });

    test("a task on an entity created and deleted in the same buffer never runs", () => {
        const buffer = new EntityCommandBuffer();
        const entity = buffer.createEntity("brief");
        const task = new HeldTask("brief");
        startTask(world, buffer, entity, task, FREE_RUNNING);
        buffer.destroyEntity(entity);
        buffer.playback(em);
        expect([task.runs.length, runningTasksOf(world).registeredCount]).toEqual([0, 0]);
    });

    test("a repeating task whose finish deletes its own entity stops", async () => {
        let owner: Entity | undefined;
        const task = new SelfDeletingTask(() => owner!, finished);
        owner = em.createEntity("self deleting");
        startTask(world, em, owner, task, POLLED_UNTIL_REMOVED);
        world.stepSimulation();
        await settledAndApplied(task, "last");
        world.stepSimulation();
        expect([task.runs.length, finished.length, em.exists(owner)]).toEqual([1, 1, false]);
    });

    test("tasks of different kinds on one entity are cancelled separately", () => {
        const entity = em.createEntity("two kinds");
        const kept = runningTask("kept", entity);
        const other = new OtherHeldTask("other");
        startTask(world, em, entity, other, FREE_RUNNING);
        em.removeComponent(entity, OtherHeldTask);
        expect([kept.lastRun.signal.aborted, other.lastRun.signal.aborted]).toEqual([false, true]);
    });
});

describe("cancelling every task", () => {
    test("stopping the world aborts every running task", () => {
        const first = runningTask("first"), second = runningTask("second");
        world.stop();
        expect([first.lastRun.signal.aborted, second.lastRun.signal.aborted]).toEqual([true, true]);
    });

    test("removeEveryTask removes every task and the RunOptions of their entities", () => {
        const first = em.createEntity("first"), second = em.createEntity("second");
        const running = runningTask("running", first), queued = runningTask("queued", second, POLLED_ONCE);
        removeEveryTask(world);
        expect([em.hasComponent(first, HeldTask), em.hasComponent(second, HeldTask), em.hasComponent(first, RunOptions)]).toEqual([false, false, false]);
        expect(running.lastRun.signal.aborted).toBe(true);
        world.stepSimulation();
        expect([queued.runs.length, runningTasksOf(world).registeredCount]).toEqual([0, 0]);
    });
});

describe("the world task entity", () => {
    test("is created once per world and again after it was deleted", () => {
        const first = worldTaskEntityOf(world);
        expect(worldTaskEntityOf(world)).toBe(first);
        expect(em.nameOf(first)).toBe("World Tasks");
        em.destroyEntity(first);
        const second = worldTaskEntityOf(world);
        expect([em.exists(second), second === first]).toEqual([true, false]);
    });
});
