import {beforeEach, describe, expect, test} from "../testing/harness";
import {consoleErrorsDuring} from "../testing/consoleErrors";
import {MemoryPlatform} from "../testing/memoryPlatform";
import type {Entity} from "../core/entity";
import type {EntityManager} from "../core/entityManager";
import {World} from "../core/world";
import {FREE_RUNNING, POLLED_ONCE, POLLED_UNTIL_REMOVED, RunOptions} from "../tasks/runOptions";
import {settled, withTaskSystems} from "../tasks/taskTestFixtures";
import type {RunMode} from "../tasks/runOptions";
import {HostedWorld} from "./hostedWorld";
import {FakeHostedWorker} from "../testing/fakeHostedWorker";
import {HostedWorldTask} from "./hostedWorldTask";
import {startHostedWorld} from "./startHostedWorld";

const SYNCHRONOUS_ONCE: RunMode = {kind: "synchronous", repeat: "once"};
const FRAME_MS = 16;

let platform: MemoryPlatform;
let world: World;
let em: EntityManager;
let host: Entity;

beforeEach(() => {
    platform = new MemoryPlatform();
    world = withTaskSystems(new World({platform}));
    em = world.entityManager;
    host = em.createEntity("Project World");
});

function hosted(worker: FakeHostedWorker, mode: RunMode = FREE_RUNNING): HostedWorldTask {
    return startHostedWorld(world, em, host, {placement: "ownWorker", worker}, mode);
}

describe("a world hosted in its own worker", () => {
    test("its entity holds the child, the run mode and a task that runs at once when free running", () => {
        const worker = new FakeHostedWorker();
        const task = hosted(worker);
        expect(em.getComponent<HostedWorld>(host, HostedWorld)!.child.worker).toBe(worker);
        expect(em.getComponent<HostedWorld>(host, HostedWorld)!.placement).toBe("ownWorker");
        expect(em.getComponent<RunOptions>(host, RunOptions)!.mode).toEqual(FREE_RUNNING);
        expect(em.getComponent<HostedWorldTask>(host, HostedWorldTask)!.child.worker).toBe(worker);
        expect(task.state).toBe("running");
    });

    test("a polled child starts hosting at the next parent update", () => {
        const task = hosted(new FakeHostedWorker(), POLLED_ONCE);
        expect(task.state).toBe("queued");
        world.stepSimulation();
        expect(task.state).toBe("running");
    });

    test("each frame the worker shows is published with its number and arrival time, applied at the next tick", async () => {
        const worker = new FakeHostedWorker();
        const task = hosted(worker);
        platform.advance(FRAME_MS);
        worker.showFrame();
        await settled();
        expect(task.result).toBeUndefined();
        world.stepSimulation();
        expect([task.result, task.resultNumber]).toEqual([{frameNumber: 1, arrivedAtMs: FRAME_MS}, 1]);
        platform.advance(FRAME_MS);
        worker.showFrame();
        worker.showFrame();
        world.stepSimulation();
        expect([task.result, task.resultNumber]).toEqual([{frameNumber: 3, arrivedAtMs: FRAME_MS + FRAME_MS}, 2]);
        expect(task.state).toBe("running");
    });

    test("deleting the entity stops the worker and stops listening to it", () => {
        const worker = new FakeHostedWorker();
        hosted(worker);
        em.destroyEntity(host);
        expect([worker.stops, worker.listenerCount]).toEqual([1, 0]);
    });

    test("hosting another child on the same entity stops the first one", () => {
        const first = new FakeHostedWorker(), second = new FakeHostedWorker();
        hosted(first);
        const task = hosted(second);
        expect([first.stops, second.stops]).toEqual([1, 0]);
        expect(em.getComponent<HostedWorld>(host, HostedWorld)!.child.worker).toBe(second);
        expect(task.state).toBe("running");
    });

    test("a failing worker makes the task failed, reported once with the entity, without stopping the parent", async () => {
        const worker = new FakeHostedWorker();
        const task = hosted(worker);
        worker.fail(new Error("the editor worker failed"));
        await settled();
        const errors = consoleErrorsDuring(() => {
            world.stepSimulation();
            world.stepSimulation();
        });
        expect([task.state, (task.error as Error).message]).toEqual(["failed", "the editor worker failed"]);
        expect(errors.map(error => error.includes(`HostedWorldTask on "Project World"`))).toEqual([true]);
        expect(worker.listenerCount).toBe(0);
    });

    test("running synchronously or starting again after a failure is refused, naming the entity", () => {
        expect(() => hosted(new FakeHostedWorker(), SYNCHRONOUS_ONCE)).toThrow(`startHostedWorld on "Project World" (entity ${host}): a world in its own worker cannot run synchronously`);
        expect(() => hosted(new FakeHostedWorker(), POLLED_UNTIL_REMOVED)).toThrow("cannot start again once its worker has failed");
        expect(em.hasComponent(host, HostedWorld)).toBe(false);
    });
});
