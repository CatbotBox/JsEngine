import {beforeEach, describe, expect, test} from "../testing/harness";
import {FakeHostedWorker} from "../testing/fakeHostedWorker";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {App} from "../core/app";
import {createSystems} from "../core/createSystems";
import type {SystemErrorHandler} from "../core/debugWorld";
import type {Entity} from "../core/entity";
import type {EntityManager} from "../core/entityManager";
import {PresentationSystemGroup} from "../core/presentationSystemGroup";
import {System} from "../core/system";
import {World} from "../core/world";
import {PredictedSimulationGroup} from "../network/predictedSimulationGroup";
import {FREE_RUNNING, POLLED_ONCE} from "../tasks/runOptions";
import type {RunMode} from "../tasks/runOptions";
import {TaskLimits} from "../tasks/taskLimits";
import {withTaskSystems} from "../tasks/taskTestFixtures";
import {HostedWorld} from "./hostedWorld";
import type {HostedChild} from "./hostedWorld";
import {HostedWorldTask} from "./hostedWorldTask";
import {HOSTED_WORLD_SYSTEMS} from "./hostedWorldSystems";
import {startHostedWorld} from "./startHostedWorld";

const SYNCHRONOUS_ONCE: RunMode = {kind: "synchronous", repeat: "once"};
const ONE_AT_ONCE = 1;
const FRAME_MS = 16;

class FailureLog implements SystemErrorHandler {
    public readonly failures: string[] = [];

    public systemFailed(system: System, error: unknown): void {
        this.failures.push(`${system.constructor.name}: ${(error as Error).message}`);
    }

    public systemRecovered(): void {
    }
}

class PresentCount {
    public presents = 0;
}

function countingWorld(platform: MemoryPlatform, count: PresentCount): World {
    const world = new World({platform});
    class CountPresents extends PresentationSystemGroup {
        override onUpdate(): void {
            count.presents++;
        }
    }
    createSystems(world, [CountPresents]);
    return world;
}

describe("hosted worlds follow the task system's rules", () => {
    let platform: MemoryPlatform;
    let world: World;
    let em: EntityManager;

    beforeEach(() => {
        platform = new MemoryPlatform();
        world = withTaskSystems(new World({platform}));
        createSystems(world, HOSTED_WORLD_SYSTEMS);
        em = world.entityManager;
    });

    function hostedOn(name: string, child: HostedChild, mode: RunMode): {readonly entity: Entity, readonly task: HostedWorldTask} {
        const entity = em.createEntity(name);
        return {entity, task: startHostedWorld(world, em, entity, child, mode)};
    }

    test("in a debug world, startHostedWorld from a system in PredictedSimulationGroup throws with the system's name and leaves its entity without a child", () => {
        const debugWorld = withTaskSystems(new App({platform}).createDebugWorld());
        const failures = new FailureLog();
        debugWorld.systemErrorHandler = failures;
        const worker = new FakeHostedWorker();
        const host = debugWorld.entityManager.createEntity("Predicted World");
        class PredictedHost extends System {
            protected override systemGroup() {
                return PredictedSimulationGroup;
            }

            public onUpdate(): void {
                startHostedWorld(this.world, this.world.entityManager, host, {placement: "ownWorker", worker}, FREE_RUNNING);
            }
        }
        debugWorld.getOrCreateSystem(PredictedHost);
        debugWorld.stepSimulation();
        expect(failures.failures).toEqual([
            "PredictedHost: startTask: PredictedHost runs in PredictedSimulationGroup, which can resimulate a tick and would start HostedWorldTask again each time; start tasks from a system outside PredictedSimulationGroup",
        ]);
        const entities = debugWorld.entityManager;
        expect([entities.hasComponent(host, HostedWorld), entities.hasComponent(host, HostedWorldTask), worker.listenerCount]).toEqual([false, false, 0]);
    });

    test("a polled child over its TaskLimits stays queued and untriggered until a running one is deleted", () => {
        world.resources.getOrCreate(TaskLimits).limit(HostedWorldTask, ONE_AT_ONCE);
        const firstWorker = new FakeHostedWorker(), secondWorker = new FakeHostedWorker();
        const first = hostedOn("First World", {placement: "ownWorker", worker: firstWorker}, POLLED_ONCE);
        const second = hostedOn("Second World", {placement: "ownWorker", worker: secondWorker}, POLLED_ONCE);
        world.stepSimulation();
        world.renderFrame(FRAME_MS);
        expect([first.task.state, second.task.state, firstWorker.triggers, secondWorker.triggers]).toEqual(["running", "queued", 1, 0]);
        em.destroyEntity(first.entity);
        world.stepSimulation();
        world.renderFrame(FRAME_MS);
        expect([second.task.state, firstWorker.stops, firstWorker.triggers, secondWorker.triggers]).toEqual(["running", 1, 1, 1]);
    });

    test("a synchronous child over its TaskLimits runs no frames until a running one is deleted", () => {
        world.resources.getOrCreate(TaskLimits).limit(HostedWorldTask, ONE_AT_ONCE);
        const firstCount = new PresentCount(), secondCount = new PresentCount();
        const first = hostedOn("First World", {placement: "sameWorker", world: countingWorld(platform, firstCount)}, SYNCHRONOUS_ONCE);
        const second = hostedOn("Second World", {placement: "sameWorker", world: countingWorld(platform, secondCount)}, SYNCHRONOUS_ONCE);
        world.stepSimulation();
        world.renderFrame(FRAME_MS);
        expect([first.task.state, second.task.state, firstCount.presents, secondCount.presents]).toEqual(["running", "queued", 1, 0]);
        em.destroyEntity(first.entity);
        world.stepSimulation();
        world.renderFrame(FRAME_MS);
        expect([second.task.state, firstCount.presents, secondCount.presents]).toEqual(["running", 1, 1]);
    });
});
