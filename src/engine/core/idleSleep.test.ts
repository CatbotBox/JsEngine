import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {ManualFrameScheduler} from "../testing/manualFrameScheduler";
import {intervalPacing} from "../platform/framePacing";
import {Input} from "../input/input";
import {Key} from "../input/key";
import {NO_MODIFIERS} from "../input/inputEvent";
import {MS_PER_SECOND} from "../math/units";
import {World} from "./world";

const TICK_RATE = 60;
const TICK_MS = MS_PER_SECOND / TICK_RATE;
const SETTLE_FRAMES = 2;
const WOKEN_FRAMES = 1;
const SAFETY_WAKE_MS = 500;
const INPUT_LINGER_MS = 1000;
const MANY_FRAMES = 200;
const NOT_REPEATED = false;

interface SleepRig {
    readonly world: World;
    readonly scheduler: ManualFrameScheduler;
    frames(count: number): void;
}

function sleepRig(sleepsWhenIdle: boolean): SleepRig {
    const scheduler = new ManualFrameScheduler();
    const platform = new MemoryPlatform({frameScheduler: scheduler});
    const world = new World({platform});
    if (sleepsWhenIdle) world.sleepWhenIdle({settleFrames: SETTLE_FRAMES, safetyWakeMs: SAFETY_WAKE_MS});
    world.startLoop();
    let nowMs = 0;
    return {
        world,
        scheduler,
        frames(count: number): void {
            for (let frame = 0; frame < count && !world.sleeping; frame++) {
                nowMs += TICK_MS;
                platform.setNow(nowMs);
                scheduler.frame(nowMs);
            }
        },
    };
}

function framesUntilAsleep(rig: SleepRig): number {
    let frames = 0;
    while (!rig.world.sleeping && frames < MANY_FRAMES) {
        rig.frames(1);
        frames++;
    }
    return frames;
}

describe("a world that sleeps when idle", () => {
    test("sleeps after its settle frames pass without a wake, waiting on the safety wake pacing, and runs frames again once woken, counting the woken frame as busy", () => {
        const rig = sleepRig(true);
        expect(framesUntilAsleep(rig)).toBe(SETTLE_FRAMES);
        expect(rig.scheduler.pacing).toEqual(intervalPacing(SAFETY_WAKE_MS));
        rig.world.wake();
        expect([rig.world.sleeping, rig.scheduler.pacing]).toEqual([false, rig.world.loopTiming.pacing]);
        expect(framesUntilAsleep(rig)).toBe(WOKEN_FRAMES + SETTLE_FRAMES);
    });

    test("the safety wake wakes it", () => {
        const rig = sleepRig(true);
        framesUntilAsleep(rig);
        rig.scheduler.frame(SAFETY_WAKE_MS);
        expect(rig.world.sleeping).toBe(false);
    });

    test("input wakes it, and it stays awake while the input lingers and while a key is held", () => {
        const rig = sleepRig(true);
        framesUntilAsleep(rig);
        const input = rig.world.resources.getOrCreate(Input);
        input.enqueue({type: "keyDown", key: Key.A, repeat: NOT_REPEATED, ...NO_MODIFIERS});
        expect(rig.world.sleeping).toBe(false);
        rig.frames(Math.ceil(INPUT_LINGER_MS / TICK_MS) + SETTLE_FRAMES);
        expect(rig.world.sleeping).toBe(false);
        input.enqueue({type: "keyUp", key: Key.A, ...NO_MODIFIERS});
        expect(framesUntilAsleep(rig)).toBeGreaterThan(INPUT_LINGER_MS / TICK_MS);
    });

    test("a world that does not ask to sleep keeps running every frame", () => {
        const rig = sleepRig(false);
        expect(framesUntilAsleep(rig)).toBe(MANY_FRAMES);
    });
});
