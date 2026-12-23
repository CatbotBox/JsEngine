import {consoleMessagesDuring} from "../testing/consoleCapture";
import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {ManualFrameScheduler} from "../testing/manualFrameScheduler";
import {App} from "./app";
import {System} from "./system";
import type {SystemCtor} from "./system";
import type {DebugWorld, SystemErrorHandler} from "./debugWorld";
import type {World} from "./world";
import {MS_PER_SECOND} from "../math/units";

const FAILING_STEPS = 3;
const PASSING_STEPS = 2;
const FAILURE = "boom";
const TICK_RATE = 60;
const ONE_TICK_MS = MS_PER_SECOND / TICK_RATE;
const DEBUG_WORLD = true;
const PLAIN_WORLD = false;

class ThrowingSystem extends System {
    public failure: string | undefined = FAILURE;

    public onUpdate(): void {
        if (this.failure !== undefined) throw new Error(this.failure);
    }
}

class LaterSystem extends System {
    public runs = 0;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ThrowingSystem];
    }

    public onUpdate(): void {
        this.runs++;
    }
}

class RecordingHandler implements SystemErrorHandler {
    public readonly calls: string[] = [];

    public systemFailed(system: System, error: unknown): void {
        this.calls.push(`${system.constructor.name} failed: ${(error as Error).message}`);
    }

    public systemRecovered(system: System): void {
        this.calls.push(`${system.constructor.name} recovered`);
    }
}

function loopingWorld(debug: boolean): {readonly world: World, readonly platform: MemoryPlatform, readonly scheduler: ManualFrameScheduler} {
    const scheduler = new ManualFrameScheduler();
    const platform = new MemoryPlatform({frameScheduler: scheduler});
    const app = new App({platform});
    const world = debug ? app.createDebugWorld() : app.createWorld();
    world.ensureSystemExists(ThrowingSystem);
    world.ensureSystemExists(LaterSystem);
    world.startLoop();
    return {world, platform, scheduler};
}

function stepTimes(world: World, steps: number): void {
    for (let step = 0; step < steps; step++) world.step();
}

function stoppedErrors(world: World): unknown[] {
    const errors: unknown[] = [];
    world.onStopped.add(event => errors.push(event.error));
    return errors;
}

describe("DebugWorld system errors", () => {
    test("with no error handler, as in a game, a throwing system stops the world's loop and is logged once", () => {
        const {world, platform, scheduler} = loopingWorld(DEBUG_WORLD);
        const stopped = stoppedErrors(world);
        platform.advance(ONE_TICK_MS);

        expect(consoleMessagesDuring("error", () => scheduler.frame(platform.now())).length).toBe(1);
        expect(stopped.map(error => (error as Error).message)).toEqual([`error while running system: ThrowingSystem Error: Error: ${FAILURE}`]);
        expect(scheduler.running).toBe(false);
    });

    test("a plain game World's loop stops when a system throws", () => {
        const {world, platform, scheduler} = loopingWorld(PLAIN_WORLD);
        platform.advance(ONE_TICK_MS);

        expect(() => scheduler.frame(platform.now())).toThrow(FAILURE);
        expect(scheduler.running).toBe(false);
        expect(world.tryGetSystem(LaterSystem)!.runs).toBe(0);
    });

    test("with an error handler, each failure goes to the handler, the systems after it still run, the world keeps running and recovery is reported once", () => {
        const handler = new RecordingHandler();
        const world = new App({platform: new MemoryPlatform()}).createDebugWorld();
        world.systemErrorHandler = handler;
        const throwing = world.getOrCreateSystem(ThrowingSystem);
        const later = world.getOrCreateSystem(LaterSystem);
        const stopped = stoppedErrors(world);

        stepTimes(world, FAILING_STEPS);
        throwing.failure = undefined;
        stepTimes(world, PASSING_STEPS);

        expect(handler.calls).toEqual([
            ...Array.from({length: FAILING_STEPS}, () => `ThrowingSystem failed: ${FAILURE}`),
            "ThrowingSystem recovered",
        ]);
        expect(later.runs).toBe(FAILING_STEPS + PASSING_STEPS);
        expect(stopped).toEqual([]);
    });
});

describe("DebugWorld system timing", () => {
    test("times each system it runs and forgets a removed system's timing", () => {
        const world = new App({platform: new MemoryPlatform()}).createDebugWorld();
        const later = world.getOrCreateSystem(LaterSystem);
        stepTimes(world, PASSING_STEPS);
        expect(world.systemAverageMs(later)).toBeDefined();

        world.removeSystem(LaterSystem);
        expect(world.systemAverageMs(later)).toBeUndefined();
    });

    test("it tells its watcher which system updates, the one around it again once an inner one is done, and none in the end", () => {
        const {world, scheduler} = loopingWorld(DEBUG_WORLD);
        const updating: (string | undefined)[] = [];
        world.getOrCreateSystem(ThrowingSystem).failure = undefined;
        (world as DebugWorld).updatingSystemWatcher = system => updating.push(system?.constructor.name);
        scheduler.frame(ONE_TICK_MS);
        const throwing = updating.indexOf(ThrowingSystem.name), later = updating.indexOf(LaterSystem.name);
        expect([throwing >= 0, updating[throwing + 1] === updating[throwing - 1], later > throwing, updating.at(-1)]).toEqual([true, true, true, undefined]);
    });
});
