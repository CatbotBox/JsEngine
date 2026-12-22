import {describe, expect, test} from "../testing/harness";
import {ASSUMED_DISPLAY_INTERVAL_MS, DISPLAY_CAPPED_PACING, displayPacing, intervalPacing, UNCAPPED_PACING} from "./framePacing";
import {FakeFrameTimers} from "./frameTimerTestFixtures";
import type {PresentationBacklog} from "./platform";
import {timerFrameScheduler} from "./timerFrameScheduler";
import {TRIGGER_SILENCE_MS, triggeredFrameScheduler} from "./triggeredFrameScheduler";
import type {TriggeredFrameScheduler} from "./triggeredFrameScheduler";

const ONE_WAITING_TRIGGER = 1;
const TWO_WAITING_TRIGGERS = 2;
const TRIGGER_EVERY_MS = 16;
const RUN_MS = 400;
const INTERVAL_MS = 10;
const CAP_INTERVAL_MS = 33;
const NO_TIME_MS = 0;
const JUST_BEFORE_SILENCE_MS = TRIGGER_SILENCE_MS - 2;
const PAST_SILENCE_MS = TRIGGER_SILENCE_MS + ASSUMED_DISPLAY_INTERVAL_MS * 3;
const FEWEST_OWN_CLOCK_FRAMES = 3;
const PRESENTED_AFTER_MS = 5;
const NO_FRAMES = 0;
const ONE_FRAME = 1;

class FakeBacklog implements PresentationBacklog {
    public full = false;
    private readonly listeners = new Set<() => void>();

    public get listenerCount(): number {
        return this.listeners.size;
    }

    public backlogged(): boolean {
        return this.full;
    }

    public onPresented(listener: () => void): () => void {
        const entry = (): void => listener();
        this.listeners.add(entry);
        return () => {
            this.listeners.delete(entry);
        };
    }

    public present(): void {
        this.full = false;
        for (const listener of [...this.listeners]) listener();
    }
}

function scheduled(timers: FakeFrameTimers, waitingTriggerLimit: number = ONE_WAITING_TRIGGER): TriggeredFrameScheduler {
    return triggeredFrameScheduler(timers.now, timerFrameScheduler(timers.now, timers), waitingTriggerLimit, timers);
}

function triggerEvery(timers: FakeFrameTimers, scheduler: TriggeredFrameScheduler, everyMs: number): () => void {
    const handle = timers.setInterval(() => scheduler.trigger(), everyMs);
    return () => timers.clearInterval(handle);
}

describe("triggeredFrameScheduler", () => {
    test("each trigger runs one frame as its own task, at the time the frame starts", () => {
        const timers = new FakeFrameTimers(), scheduler = scheduled(timers), frames: number[] = [];
        const stop = scheduler.start(displayPacing(), frameTimeMs => frames.push(frameTimeMs));
        scheduler.trigger();
        expect(frames).toEqual([]);
        timers.runFor(NO_TIME_MS);
        expect(frames).toEqual([0]);
        stop();
    });

    test("triggers that come before the frame starts merge into the waiting triggers the scheduler keeps", () => {
        for (const limit of [ONE_WAITING_TRIGGER, TWO_WAITING_TRIGGERS]) {
            const timers = new FakeFrameTimers(), scheduler = scheduled(timers, limit);
            let frames = 0;
            const stop = scheduler.start(displayPacing(), () => frames++);
            scheduler.trigger();
            scheduler.trigger();
            scheduler.trigger();
            timers.runFor(NO_TIME_MS);
            expect(frames).toBe(limit);
            stop();
        }
    });

    test("a trigger that comes during a frame starts the next frame as soon as that one finishes", () => {
        const timers = new FakeFrameTimers(), scheduler = scheduled(timers);
        const frames: number[] = [];
        const stop = scheduler.start(displayPacing(), frameTimeMs => {
            frames.push(frameTimeMs);
            if (frames.length > 1) return;
            scheduler.trigger();
            scheduler.trigger();
        });
        scheduler.trigger();
        timers.runFor(NO_TIME_MS);
        expect(frames).toEqual([0, 1]);
        stop();
    });

    test("steady triggers run one frame each and the world never runs on its own clock", () => {
        const timers = new FakeFrameTimers(), scheduler = scheduled(timers);
        let frames = 0;
        const stop = scheduler.start(displayPacing(), () => frames++);
        const stopTriggers = triggerEvery(timers, scheduler, TRIGGER_EVERY_MS);
        timers.runFor(RUN_MS);
        expect(frames).toBe(Math.floor(RUN_MS / TRIGGER_EVERY_MS));
        stopTriggers();
        stop();
    });

    test("with no trigger for the silence time the world runs on its own clock until triggers come back", () => {
        const timers = new FakeFrameTimers(), scheduler = scheduled(timers);
        let frames = 0;
        const stop = scheduler.start(displayPacing(), () => frames++);
        timers.runFor(JUST_BEFORE_SILENCE_MS);
        expect(frames).toBe(0);
        timers.runFor(PAST_SILENCE_MS);
        expect(frames).toBeGreaterThan(FEWEST_OWN_CLOCK_FRAMES - 1);
        const ownClockFrames = frames;
        scheduler.trigger();
        timers.runFor(JUST_BEFORE_SILENCE_MS);
        expect(frames).toBe(ownClockFrames + 1);
        timers.runFor(PAST_SILENCE_MS);
        expect(frames).toBeGreaterThan(ownClockFrames + 1);
        stop();
    });

    test("interval and uncapped pacing run on the own clock, and triggers add no frames to them", () => {
        for (const pacing of [intervalPacing(INTERVAL_MS), UNCAPPED_PACING]) {
            const framesWith = (tick: (scheduler: TriggeredFrameScheduler) => void): number => {
                const timers = new FakeFrameTimers(), scheduler = scheduled(timers);
                let frames = 0;
                const stop = scheduler.start(pacing, () => frames++);
                const ticks = timers.setInterval(() => tick(scheduler), TRIGGER_EVERY_MS);
                timers.runFor(RUN_MS);
                timers.clearInterval(ticks);
                stop();
                return frames;
            };
            expect(framesWith(scheduler => scheduler.trigger())).toBe(framesWith(() => {}));
        }
    });

    test("a capped pacing holds a trigger that comes sooner than the cap until the cap allows its frame", () => {
        const timers = new FakeFrameTimers(), scheduler = scheduled(timers);
        const frames: number[] = [];
        const stop = scheduler.start(displayPacing(CAP_INTERVAL_MS), frameTimeMs => frames.push(frameTimeMs));
        const stopTriggers = triggerEvery(timers, scheduler, TRIGGER_EVERY_MS);
        timers.runFor(RUN_MS);
        const gaps = frames.slice(1).map((timeMs, index) => timeMs - frames[index]);
        expect(gaps.length).toBeGreaterThan(Math.floor(RUN_MS / CAP_INTERVAL_MS) - TWO_WAITING_TRIGGERS);
        expect(gaps.every(gapMs => gapMs >= CAP_INTERVAL_MS)).toBe(true);
        stopTriggers();
        stop();
    });

    test("a trigger that comes while the presentation backlog is full waits for the next presented frame and is not lost", () => {
        const timers = new FakeFrameTimers(), scheduler = scheduled(timers), backlog = new FakeBacklog();
        const frames: number[] = [];
        const stop = scheduler.start(displayPacing(), frameTimeMs => frames.push(frameTimeMs), backlog);
        backlog.full = true;
        scheduler.trigger();
        timers.runFor(PRESENTED_AFTER_MS);
        expect(frames).toEqual([]);
        backlog.present();
        timers.runFor(NO_TIME_MS);
        expect(frames).toEqual([PRESENTED_AFTER_MS]);
        stop();
        expect([backlog.listenerCount, timers.pendingTaskCount]).toEqual([0, 0]);
    });

    test("while triggers keep coming, a trigger waits at most the silence time for a backlog that stays full, then runs its frame", () => {
        const timers = new FakeFrameTimers(), scheduler = scheduled(timers), backlog = new FakeBacklog();
        let frames = NO_FRAMES;
        const stop = scheduler.start(displayPacing(), () => frames++, backlog);
        backlog.full = true;
        scheduler.trigger();
        timers.runFor(JUST_BEFORE_SILENCE_MS);
        scheduler.trigger();
        expect(frames).toBe(NO_FRAMES);
        timers.runFor(ASSUMED_DISPLAY_INTERVAL_MS);
        expect(frames).toBe(ONE_FRAME);
        stop();
    });

    test("caps reach it as display pacing, and stopping ends its frames, its silence watch and its own clock", () => {
        const timers = new FakeFrameTimers(), scheduler = scheduled(timers);
        expect(scheduler.cappedPacing).toBe(DISPLAY_CAPPED_PACING);
        let frames = 0;
        const stop = scheduler.start(displayPacing(), () => frames++);
        timers.runFor(PAST_SILENCE_MS);
        const framesBeforeStop = frames;
        scheduler.trigger();
        stop();
        scheduler.trigger();
        timers.runFor(PAST_SILENCE_MS);
        expect(frames).toBe(framesBeforeStop);
        expect(timers.pendingTaskCount).toBe(0);
    });
});
