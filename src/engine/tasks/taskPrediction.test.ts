import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {App} from "../core/app";
import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import type {DebugWorld, SystemErrorHandler} from "../core/debugWorld";
import {System} from "../core/system";
import {World} from "../core/world";
import {PredictedSimulationGroup} from "../network/predictedSimulationGroup";
import {FREE_RUNNING} from "./runOptions";
import {startTask} from "./startTask";
import {HeldTask, withTaskSystems} from "./taskTestFixtures";

class FailureLog implements SystemErrorHandler {
    public readonly failures: string[] = [];

    public systemFailed(system: System, error: unknown): void {
        this.failures.push(`${system.constructor.name}: ${(error as Error).message}`);
    }

    public systemRecovered(): void {
    }
}

let started: HeldTask[];

function startHeldTask(system: System): void {
    const task = new HeldTask(system.constructor.name);
    startTask(system.world, system.world.entityManager, system.world.entityManager.createEntity(), task, FREE_RUNNING);
    started.push(task);
}

class PredictedStarter extends System {
    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    public onUpdate(): void {
        startHeldTask(this);
    }
}

class UnpredictedStarter extends System {
    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public onUpdate(): void {
        startHeldTask(this);
    }
}

let world: DebugWorld;
let failures: FailureLog;

beforeEach(() => {
    started = [];
    failures = new FailureLog();
    world = withTaskSystems(new App({platform: new MemoryPlatform()}).createDebugWorld());
    world.systemErrorHandler = failures;
});

describe("starting tasks from predicted systems", () => {
    test("in a debug world, startTask from a system in PredictedSimulationGroup throws with the system's name and starts nothing", () => {
        world.getOrCreateSystem(PredictedStarter);
        world.stepSimulation();
        expect(failures.failures).toEqual([
            "PredictedStarter: startTask: PredictedStarter runs in PredictedSimulationGroup, which can resimulate a tick and would start HeldTask again each time; start tasks from a system outside PredictedSimulationGroup",
        ]);
        expect(started).toEqual([]);
    });

    test("a system outside PredictedSimulationGroup starts tasks in a debug world that has the group", () => {
        world.getOrCreateSystem(PredictedSimulationGroup);
        world.getOrCreateSystem(UnpredictedStarter);
        world.stepSimulation();
        expect([failures.failures, started.map(task => task.state)]).toEqual([[], ["running"]]);
    });

    test("a plain world does not check", () => {
        const plain = withTaskSystems(new World({platform: new MemoryPlatform()}));
        plain.getOrCreateSystem(PredictedStarter);
        plain.stepSimulation();
        expect(started.map(task => task.state)).toEqual(["running"]);
    });
});
