import {beforeEach, describe, expect, test} from "../testing/harness";
import {ManualFrameScheduler} from "../testing/manualFrameScheduler";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {createSystems} from "../core/createSystems";
import {System} from "../core/system";
import {World} from "../core/world";
import {HostedWorldClock, platformOnClock} from "./hostedWorldClock";

const START_MS = 1000;
const ELAPSED_MS = 100;

let platform: MemoryPlatform;
let clock: HostedWorldClock;

beforeEach(() => {
    platform = new MemoryPlatform({now: START_MS});
    clock = new HostedWorldClock(platform.now);
});

describe("HostedWorldClock", () => {
    test("runs with its parent's clock, stands still while paused, and goes on from there", () => {
        platform.advance(ELAPSED_MS);
        expect(clock.now()).toBe(START_MS + ELAPSED_MS);
        clock.pause();
        platform.advance(ELAPSED_MS);
        expect([clock.paused, clock.now()]).toEqual([true, START_MS + ELAPSED_MS]);
        clock.resume();
        platform.advance(ELAPSED_MS);
        expect([clock.paused, clock.now()]).toEqual([false, START_MS + 2 * ELAPSED_MS]);
    });

    test("runs at another speed without a jump, also when it is set while paused, and refuses what is no speed", () => {
        platform.advance(ELAPSED_MS);
        clock.runAtSpeed(0.5);
        expect(clock.now()).toBe(START_MS + ELAPSED_MS);
        platform.advance(ELAPSED_MS);
        expect(clock.now()).toBe(START_MS + 1.5 * ELAPSED_MS);
        clock.pause();
        clock.runAtSpeed(2);
        platform.advance(ELAPSED_MS);
        expect([clock.speed, clock.now()]).toEqual([2, START_MS + 1.5 * ELAPSED_MS]);
        clock.resume();
        platform.advance(ELAPSED_MS);
        expect(clock.now()).toBe(START_MS + 3.5 * ELAPSED_MS);
        for (const speed of [-1, NaN, Infinity]) expect(() => clock.runAtSpeed(speed)).toThrow("is not a speed");
    });

    test("a world on it, with frame times from the parent's scheduler, ticks only while it runs and once for each step", () => {
        const scheduler = new ManualFrameScheduler();
        platform = new MemoryPlatform({frameScheduler: scheduler, files: {"a.txt": "text"}});
        clock = new HostedWorldClock(platform.now);
        const world = new World({platform: platformOnClock(platform, clock)});
        let ticks = 0;
        class CountTicks extends System {
            onUpdate(): void {
                ticks++;
            }
        }
        createSystems(world, [CountTicks]);
        const ticksOfFrame = (): number => {
            const before = ticks;
            platform.advance(world.loopTiming.tickDeltaMs);
            scheduler.frame(platform.now());
            return ticks - before;
        };
        world.startLoop();
        expect([ticksOfFrame(), world.platform.files.readText("a.txt")]).toEqual([1, "text"]);
        clock.pause();
        expect([ticksOfFrame(), ticksOfFrame()]).toEqual([0, 0]);
        clock.stepTick(world);
        expect([ticksOfFrame(), ticksOfFrame()]).toEqual([1, 0]);
        clock.resume();
        expect(ticksOfFrame()).toBe(1);
    });
});
