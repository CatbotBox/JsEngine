import {beforeEach, describe, expect, test} from "../testing/harness";
import {consoleMessagesDuring} from "../testing/consoleCapture";
import {MemoryPlatform} from "../testing/memoryPlatform";
import type {Entity} from "../core/entity";
import type {EntityManager} from "../core/entityManager";
import {World} from "../core/world";
import {createSystems} from "../core/createSystems";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import type {SystemGroup} from "../core/systemGroup";
import {RenderingSystemGroup} from "../rendering/renderingSystemGroup";
import {FREE_RUNNING, POLLED_ONCE, POLLED_UNTIL_REMOVED, RunOptions} from "../tasks/runOptions";
import {settled, withTaskSystems} from "../tasks/taskTestFixtures";
import type {RunMode} from "../tasks/runOptions";
import {HostedWorld} from "./hostedWorld";
import type {HostedChild, HostedWorker} from "./hostedWorld";
import {FakeHostedWorker} from "../testing/fakeHostedWorker";
import {HostedWorldTask} from "./hostedWorldTask";
import {HOSTED_WORLD_SYSTEMS} from "./hostedWorldSystems";
import {startHostedWorld} from "./startHostedWorld";

function workerOf(child: HostedChild): HostedWorker | undefined {
    return child.placement === "ownWorker" ? child.worker : undefined;
}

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
        expect(workerOf(em.getComponent<HostedWorld>(host, HostedWorld)!.child)).toBe(worker);
        expect(em.getComponent<HostedWorld>(host, HostedWorld)!.placement).toBe("ownWorker");
        expect(em.getComponent<RunOptions>(host, RunOptions)!.mode).toEqual(FREE_RUNNING);
        expect(workerOf(em.getComponent<HostedWorldTask>(host, HostedWorldTask)!.child)).toBe(worker);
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
        expect(workerOf(em.getComponent<HostedWorld>(host, HostedWorld)!.child)).toBe(second);
        expect(task.state).toBe("running");
    });

    test("a failing worker makes the task failed, reported once with the entity, without stopping the parent", async () => {
        const worker = new FakeHostedWorker();
        const task = hosted(worker);
        worker.fail(new Error("the editor worker failed"));
        await settled();
        const errors = consoleMessagesDuring("error", () => {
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

describe("the hosted world trigger system", () => {
    beforeEach(() => {
        createSystems(world, HOSTED_WORLD_SYSTEMS);
    });

    test("triggers a running polled child once per parent frame, from the frame after its task starts", () => {
        const worker = new FakeHostedWorker();
        hosted(worker, POLLED_ONCE);
        world.renderFrame(FRAME_MS);
        expect(worker.triggers).toBe(0);
        world.stepSimulation();
        world.renderFrame(FRAME_MS);
        world.renderFrame(FRAME_MS);
        expect(worker.triggers).toBe(2);
    });

    test("triggers after the parent has drawn its frame, so the child hears first of the frames the parent let go", () => {
        const worker = new FakeHostedWorker();
        const triggersWhileDrawing: number[] = [];
        class DrawingProbe extends System {
            protected override systemGroup(): SystemCtor<SystemGroup> {
                return RenderingSystemGroup;
            }

            onUpdate(): void {
                triggersWhileDrawing.push(worker.triggers);
            }
        }
        createSystems(world, [RenderingSystemGroup, DrawingProbe]);
        hosted(worker, POLLED_ONCE);
        world.stepSimulation();
        world.renderFrame(FRAME_MS);
        world.renderFrame(FRAME_MS);
        expect([triggersWhileDrawing, worker.triggers]).toEqual([[0, 1], 2]);
    });

    test("never triggers a free running child, nor a polled one whose worker failed", async () => {
        const free = new FakeHostedWorker();
        hosted(free);
        world.renderFrame(FRAME_MS);
        expect(free.triggers).toBe(0);
        const failing = new FakeHostedWorker();
        const task = hosted(failing, POLLED_ONCE);
        world.stepSimulation();
        failing.fail(new Error("the editor worker failed"));
        await settled();
        consoleMessagesDuring("error", () => world.stepSimulation());
        world.renderFrame(FRAME_MS);
        expect([task.state, failing.triggers]).toEqual(["failed", 0]);
    });
});
