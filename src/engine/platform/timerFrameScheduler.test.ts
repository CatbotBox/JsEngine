import {describe, expect, test} from "../testing/harness";
import {ScriptedBacklog} from "../testing/scriptedBacklog";
import {FakeFrameTimers} from "./frameTimerTestFixtures";
import {timerFrameScheduler} from "./timerFrameScheduler";
import {ASSUMED_DISPLAY_INTERVAL_MS, displayPacing, intervalPacing, UNCAPPED_PACING} from "./framePacing";
import type {FramePacing, PresentationBacklog} from "./platform";

const BACKLOGGED = true;
const INTERVAL_MS = 10;
const RUN_MS = 120;
const MIN_UNCAPPED_FRAMES = 50;
const CAP_INTERVAL_MS = 25;
const SETTLE_MS = 30;
const FRAMES_BEFORE_STOP = 3;
const FLOAT_TOLERANCE_MS = 1e-6;
const FRAMES_BEFORE_THE_FIRST_WAIT = 1;
const SPARE_WAIT_FRAMES = 3;
const FIRST_FRAME_ONLY = 1;

function framesDuring(pacing: FramePacing, runMs: number, timers: FakeFrameTimers = new FakeFrameTimers(), backlog?: PresentationBacklog): number[] {
    const frameTimes: number[] = [];
    const stop = timerFrameScheduler(timers.now, timers).start(pacing, frameTimeMs => frameTimes.push(frameTimeMs), backlog);
    timers.runFor(runMs);
    stop();
    const stoppedAt = frameTimes.length;
    timers.runFor(SETTLE_MS);
    expect(frameTimes.length).toBe(stoppedAt);
    expect(timers.pendingTaskCount).toBe(0);
    return frameTimes;
}

function gapsOf(frameTimes: readonly number[]): number[] {
    return frameTimes.slice(1).map((timeMs, index) => timeMs - frameTimes[index]);
}

describe("timerFrameScheduler", () => {
    test("interval pacing, and display pacing at its cap, report frame times at least one interval apart whatever the presentation backlog", () => {
        for (const [pacing, intervalMs] of [[intervalPacing(INTERVAL_MS), INTERVAL_MS], [displayPacing(CAP_INTERVAL_MS), CAP_INTERVAL_MS]] as const) {
            const backlog = new ScriptedBacklog(BACKLOGGED);
            const frameTimes = framesDuring(pacing, RUN_MS, new FakeFrameTimers(), backlog);
            expect(frameTimes.length).toBeGreaterThan(Math.floor(RUN_MS / intervalMs / 2));
            expect(gapsOf(frameTimes).every(gapMs => gapMs >= intervalMs - FLOAT_TOLERANCE_MS)).toBe(true);
            expect(backlog.listenerCount).toBe(0);
        }
    });

    test("uncapped pacing runs frames back to back, yielding between them", () => {
        const timers = new FakeFrameTimers();
        let timerFired = false;
        timers.setTimeout(() => timerFired = true, INTERVAL_MS);
        const frameTimes = framesDuring(UNCAPPED_PACING, RUN_MS, timers);
        expect(frameTimes.length).toBeGreaterThan(MIN_UNCAPPED_FRAMES);
        expect(timerFired).toBe(true);
    });

    test("uncapped pacing waits instead of spinning while the presentation is backlogged, and a presented frame wakes it at once", () => {
        const timers = new FakeFrameTimers();
        const backlog = new ScriptedBacklog(BACKLOGGED);
        let frames = 0;
        const stop = timerFrameScheduler(timers.now, timers).start(UNCAPPED_PACING, () => frames++, backlog);
        try {
            timers.runFor(RUN_MS);
            expect(frames).toBeGreaterThan(FIRST_FRAME_ONLY);
            expect(frames).toBeLessThan(Math.ceil(RUN_MS / ASSUMED_DISPLAY_INTERVAL_MS) + SPARE_WAIT_FRAMES);
            const framesBeforePresenting = frames;
            backlog.present();
            timers.runNextTask();
            expect(frames).toBe(framesBeforePresenting + 1);
        } finally {
            stop();
        }
    });

    test("uncapped pacing runs back to back again once the presentation catches up", () => {
        const timers = new FakeFrameTimers();
        const backlog = new ScriptedBacklog(BACKLOGGED);
        let frames = 0;
        const stop = timerFrameScheduler(timers.now, timers).start(UNCAPPED_PACING, () => frames++, backlog);
        timers.runNextTask();
        expect([frames, backlog.listenerCount]).toEqual([FRAMES_BEFORE_THE_FIRST_WAIT, 1]);
        backlog.isBacklogged = false;
        backlog.present();
        timers.runFor(RUN_MS);
        stop();
        expect(frames).toBeGreaterThan(MIN_UNCAPPED_FRAMES);
    });

    test("stopping a waiting loop stops listening and ignores later presented frames", () => {
        const timers = new FakeFrameTimers();
        const backlog = new ScriptedBacklog(BACKLOGGED);
        let frames = 0;
        const stop = timerFrameScheduler(timers.now, timers).start(UNCAPPED_PACING, () => frames++, backlog);
        timers.runNextTask();
        stop();
        backlog.present();
        timers.runFor(SETTLE_MS);
        expect([frames, backlog.listenerCount, timers.pendingTaskCount]).toEqual([FRAMES_BEFORE_THE_FIRST_WAIT, 0, 0]);
    });

    test("a frame callback can stop its own loop", () => {
        for (const pacing of [intervalPacing(INTERVAL_MS), UNCAPPED_PACING]) {
            const timers = new FakeFrameTimers();
            let frames = 0;
            const stop = timerFrameScheduler(timers.now, timers).start(pacing, () => {
                frames++;
                if (frames === FRAMES_BEFORE_STOP) stop();
            });
            timers.runFor(RUN_MS);
            expect(frames).toBe(FRAMES_BEFORE_STOP);
            expect(timers.pendingTaskCount).toBe(0);
        }
    });
});
