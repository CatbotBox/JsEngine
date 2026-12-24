import {beforeEach, describe, expect, test} from "../testing/harness";
import {consoleMessagesDuring} from "../testing/consoleCapture";
import {ManualFrameScheduler} from "../testing/manualFrameScheduler";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {createSystems} from "../core/createSystems";
import type {Entity} from "../core/entity";
import type {EntityManager} from "../core/entityManager";
import {PresentationSystemGroup} from "../core/presentationSystemGroup";
import {System} from "../core/system";
import {World} from "../core/world";
import type {WorldStoppedEvent} from "../core/world";
import {FREE_RUNNING, POLLED_ONCE} from "../tasks/runOptions";
import type {RunMode} from "../tasks/runOptions";
import {settled, withTaskSystems} from "../tasks/taskTestFixtures";
import {HostedWorld} from "./hostedWorld";
import {HostedWorldTask} from "./hostedWorldTask";
import {HOSTED_WORLD_SYSTEMS} from "./hostedWorldSystems";
import {startHostedWorld} from "./startHostedWorld";

const SYNCHRONOUS_ONCE: RunMode = {kind: "synchronous", repeat: "once"};
const SYNCHRONOUS_UNTIL_REMOVED: RunMode = {kind: "synchronous", repeat: "untilRemoved"};
const PARENT_FRAME_MS = 16;
const ELAPSED_MS = 50;
const CHILD_FRAME_AT_MS = 20;
const SLOW_FRAME_MS = 40;

class ChildCounts {
    public ticks = 0;
    public presents = 0;
    public failure: Error | undefined = undefined;
}

let platform: MemoryPlatform;
let parent: World;
let em: EntityManager;
let host: Entity;

beforeEach(() => {
    platform = new MemoryPlatform();
    parent = withTaskSystems(new World({platform}));
    createSystems(parent, HOSTED_WORLD_SYSTEMS);
    em = parent.entityManager;
    host = em.createEntity("Preview World");
});

function childWorld(childPlatform: MemoryPlatform = platform): {readonly world: World, readonly counts: ChildCounts, readonly stops: WorldStoppedEvent[]} {
    const counts = new ChildCounts(), stops: WorldStoppedEvent[] = [];
    const world = new World({platform: childPlatform});
    class CountTicks extends System {
        onUpdate(): void {
            if (counts.failure !== undefined) throw counts.failure;
            counts.ticks++;
        }
    }
    class CountPresents extends PresentationSystemGroup {
        override onUpdate(): void {
            counts.presents++;
        }
    }
    createSystems(world, [CountTicks, CountPresents]);
    world.onStopped.add(event => stops.push(event));
    return {world, counts, stops};
}

function hosted(world: World, mode: RunMode = SYNCHRONOUS_ONCE): HostedWorldTask {
    return startHostedWorld(parent, em, host, {placement: "sameWorker", world}, mode);
}

describe("a world hosted in the same worker", () => {
    test("synchronous: each parent frame runs exactly one child frame, with the ticks due from the child's elapsed time", () => {
        const {world, counts} = childWorld();
        const task = hosted(world);
        expect(em.getComponent<HostedWorld>(host, HostedWorld)!.placement).toBe("sameWorker");
        parent.renderFrame(PARENT_FRAME_MS);
        expect(counts.presents).toBe(0);
        parent.stepSimulation();
        expect(task.state).toBe("running");
        platform.advance(ELAPSED_MS);
        parent.renderFrame(PARENT_FRAME_MS);
        expect([counts.presents, counts.ticks]).toEqual([1, Math.floor(ELAPSED_MS / world.loopTiming.tickDeltaMs)]);
        const ticksSoFar = counts.ticks;
        parent.renderFrame(PARENT_FRAME_MS);
        expect([counts.presents, counts.ticks]).toEqual([2, ticksSoFar]);
        parent.stepSimulation();
        expect(task.result?.frameNumber).toBe(2);
    });

    test("free running: the child runs on its own clock, and parent frames run none of its frames", () => {
        const scheduler = new ManualFrameScheduler();
        const {world, counts} = childWorld(new MemoryPlatform({frameScheduler: scheduler}));
        const task = hosted(world, FREE_RUNNING);
        expect(task.state).toBe("running");
        parent.renderFrame(PARENT_FRAME_MS);
        expect(counts.presents).toBe(0);
        scheduler.frame(CHILD_FRAME_AT_MS);
        expect(counts.presents).toBe(1);
    });

    test("a task knows how long its last frame took, and a frame that was held back took no time", () => {
        const {world} = childWorld();
        class SlowPresents extends PresentationSystemGroup {
            override onUpdate(): void {
                platform.advance(SLOW_FRAME_MS);
            }
        }
        createSystems(world, [SlowPresents]);
        const task = hosted(world);
        parent.stepSimulation();
        parent.renderFrame(PARENT_FRAME_MS);
        expect(task.lastFrameMs).toBe(SLOW_FRAME_MS);
        task.allowFrames(0);
        parent.renderFrame(PARENT_FRAME_MS);
        expect(task.lastFrameMs).toBe(0);
    });

    test("deleting the entity stops the child world once, and parent frames run no more of its frames", () => {
        const {world, counts, stops} = childWorld();
        hosted(world);
        parent.stepSimulation();
        parent.renderFrame(PARENT_FRAME_MS);
        em.destroyEntity(host);
        parent.renderFrame(PARENT_FRAME_MS);
        expect([stops, counts.presents]).toEqual([[{error: undefined}], 1]);
    });

    test("a child frame that throws stops the child world with the error and fails the task, while the parent runs on", async () => {
        const {world, counts, stops} = childWorld();
        const task = hosted(world);
        parent.stepSimulation();
        counts.failure = new Error("the preview broke");
        platform.advance(ELAPSED_MS);
        parent.renderFrame(PARENT_FRAME_MS);
        await settled();
        const errors = consoleMessagesDuring("error", () => parent.stepSimulation());
        parent.renderFrame(PARENT_FRAME_MS);
        expect([task.state, (task.error as Error).message, stops.map(stop => (stop.error as Error).message)]).toEqual(["failed", "the preview broke", ["the preview broke"]]);
        expect(errors.map(error => error.includes(`HostedWorldTask on "Preview World"`))).toEqual([true]);
        expect(counts.presents).toBe(0);
    });

    test("running polled or starting again after a failure is refused, naming the entity", () => {
        const {world} = childWorld();
        expect(() => hosted(world, POLLED_ONCE)).toThrow(`startHostedWorld on "Preview World" (entity ${host}): a world in the same worker cannot run polled`);
        expect(() => hosted(world, SYNCHRONOUS_UNTIL_REMOVED)).toThrow("cannot start again once it has failed and stopped");
        expect(em.hasComponent(host, HostedWorld)).toBe(false);
    });
});
