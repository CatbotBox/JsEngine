import {describe, expect, test} from "../../engine/testing/harness";
import {ManualFrameScheduler} from "../../engine/testing/manualFrameScheduler";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {PresenterBacklogs} from "../../engine/core/presenterBacklogs";
import {World} from "../../engine/core/world";
import {FrameLoopSettings, UNCAPPED_RENDER_RATE} from "../../engine/core/frameLoopSettings";
import type {RendererKind} from "../../engine/core/activeRenderers";
import {DISPLAY_CAPPED_PACING, displayPacing, INTERVAL_CAPPED_PACING, intervalPacing, UNCAPPED_PACING} from "../../engine/platform/framePacing";
import {animationFrameScheduler, displayFrameScheduler} from "./animationFrameScheduler";
import {MS_PER_SECOND} from "../../engine/math/units";
import {FakeAnimationFrames} from "./testing/fakeAnimationFrames";

const SIXTY_HZ_MS = MS_PER_SECOND / 60;
const HUNDRED_FORTY_FOUR_HZ_MS = MS_PER_SECOND / 144;
const THIRTY_HZ_MS = MS_PER_SECOND / 30;
const JITTER_MS = [0.3, -0.4, 0.2, -0.1, 0.4, -0.3];
const NO_JITTER_MS = [0];
const START_MS = 500;
const GPU_RENDERER: RendererKind = "gpu";
const DEFAULT_TICK_RATE = 60;
const DEFAULT_MAX_CATCH_UP_TICKS = 5;
const STALL_MS = 10 * MS_PER_SECOND;

function refreshForASecond(refresh: (timestampMs: number) => void, intervalMs: number, jitterMs: readonly number[] = NO_JITTER_MS): void {
    const refreshes = Math.round(MS_PER_SECOND / intervalMs);
    for (let index = 0; index < refreshes; index++) refresh(START_MS + index * intervalMs + jitterMs[index % jitterMs.length]);
}

describe("animationFrameScheduler", () => {
    const CASES: [proves: string, refreshMs: number, capMs: number | undefined, jitterMs: readonly number[], frames: number][] = [
        ["without a cap presents on every display refresh", HUNDRED_FORTY_FOUR_HZ_MS, undefined, NO_JITTER_MS, 144],
        ["a cap below the display rate skips refreshes, keeping the nearest one to each deadline", HUNDRED_FORTY_FOUR_HZ_MS, SIXTY_HZ_MS, NO_JITTER_MS, 60],
        ["a cap equal to the display rate keeps every jittered refresh", SIXTY_HZ_MS, SIXTY_HZ_MS, JITTER_MS, 60],
        ["a cap above the display rate cannot add frames", THIRTY_HZ_MS, SIXTY_HZ_MS, NO_JITTER_MS, 30],
    ];
    for (const [proves, refreshMs, capMs, jitterMs, frames] of CASES) {
        test(proves, () => {
            const display = new FakeAnimationFrames(), frameTimesMs: number[] = [];
            animationFrameScheduler(display, new ManualFrameScheduler()).start(displayPacing(capMs), timeMs => frameTimesMs.push(timeMs));
            refreshForASecond(timestampMs => display.refresh(timestampMs), refreshMs, jitterMs);
            expect([frameTimesMs.length, frameTimesMs[0]]).toEqual([frames, START_MS + jitterMs[0]]);
        });
    }

    test("interval and uncapped pacing go to the fallback scheduler with the presentation backlog", () => {
        const display = new FakeAnimationFrames(), fallback = new ManualFrameScheduler(), backlog = new PresenterBacklogs();
        for (const pacing of [intervalPacing(SIXTY_HZ_MS), UNCAPPED_PACING]) {
            animationFrameScheduler(display, fallback).start(pacing, () => undefined, backlog);
            expect([fallback.pacing, fallback.backlog === backlog, display.waiting]).toEqual([pacing, true, 0]);
        }
    });

    test("stopping cancels the pending refresh, also from inside a frame", () => {
        const display = new FakeAnimationFrames(), scheduler = animationFrameScheduler(display, new ManualFrameScheduler());
        scheduler.start(displayPacing(), () => undefined)();
        expect(display.waiting).toBe(0);
        const stop = scheduler.start(displayPacing(), () => stop());
        display.refresh(START_MS);
        expect(display.waiting).toBe(0);
    });

    test("a host with animation frames paces display frames with them, capped ones only when it asks for it; one without falls back to timers", () => {
        const display = new FakeAnimationFrames(), now = () => START_MS;
        const host = {requestAnimationFrame: display.requestAnimationFrame.bind(display), cancelAnimationFrame: display.cancelAnimationFrame.bind(display)};
        const schedulers = [displayFrameScheduler(host, now, DISPLAY_CAPPED_PACING), displayFrameScheduler(host, now), displayFrameScheduler({}, now, DISPLAY_CAPPED_PACING)];
        expect(schedulers.map(scheduler => {
            const stop = scheduler.start(displayPacing(), () => undefined), waiting = display.waiting;
            stop();
            return [scheduler.cappedPacing, waiting];
        })).toEqual([[DISPLAY_CAPPED_PACING, 1], [INTERVAL_CAPPED_PACING, 1], [undefined, 0]]);
    });
});

describe("a gpu world paced by animation frames", () => {
    interface DisplayWorld {
        readonly world: World;
        readonly settings: FrameLoopSettings;
        readonly display: FakeAnimationFrames;
        readonly fallback: ManualFrameScheduler;
        refreshAt(timestampMs: number): void;
    }

    function displayWorld(refreshMs: number): DisplayWorld {
        const display = new FakeAnimationFrames(), fallback = new ManualFrameScheduler();
        const platform = new MemoryPlatform({frameScheduler: animationFrameScheduler(display, fallback, DISPLAY_CAPPED_PACING), now: START_MS - refreshMs});
        const world = new World({platform}), settings = world.resources.insert(new FrameLoopSettings());
        world.renderers.add(GPU_RENDERER);
        const refreshAt = (timestampMs: number): void => {
            platform.setNow(timestampMs);
            display.refresh(timestampMs);
        };
        return {world, settings, display, fallback, refreshAt};
    }

    const DISPLAYS: [proves: string, refreshMs: number, jitterMs: readonly number[], frames: number, ticks: number][] = [
        ["the default render rate presents on every refresh of a 60 Hz display, one tick each, through jitter", SIXTY_HZ_MS, JITTER_MS, 60, 60],
        ["a 144 Hz display presents the default render rate's 60 frames a second, the last one before the 60th tick is due", HUNDRED_FORTY_FOUR_HZ_MS, NO_JITTER_MS, 60, 59],
        ["a 30 Hz display presents every refresh and catches the simulation up with two ticks a frame", THIRTY_HZ_MS, NO_JITTER_MS, 30, 60],
    ];
    for (const [proves, refreshMs, jitterMs, frames, ticks] of DISPLAYS) {
        test(proves, () => {
            const {world, refreshAt} = displayWorld(refreshMs);
            world.startLoop();
            refreshForASecond(refreshAt, refreshMs, jitterMs);
            expect([world.time.frameCount, world.time.tickCount]).toEqual([frames, ticks]);
        });
    }

    test("a display that stops refreshing (a hidden page) resumes with at most maxCatchUpTicks ticks", () => {
        const {world, refreshAt} = displayWorld(SIXTY_HZ_MS);
        world.startLoop();
        refreshAt(START_MS);
        refreshAt(START_MS + STALL_MS);
        expect(world.time.tickCount).toBe(1 + DEFAULT_MAX_CATCH_UP_TICKS);
    });

    test("switching to uncapped inside a display frame stops the display frames and hands over to the fallback, which gets the presentation backlog", () => {
        const {world, settings, display, fallback, refreshAt} = displayWorld(SIXTY_HZ_MS);
        world.startLoop();
        refreshAt(START_MS);
        settings.renderRate = UNCAPPED_RENDER_RATE;
        refreshAt(START_MS + SIXTY_HZ_MS);
        expect([fallback.pacing, fallback.backlog === world.presenterBacklogs, display.waiting, world.time.tickCount]).toEqual([UNCAPPED_PACING, true, 0, 2]);
        fallback.frame(START_MS + 2 * SIXTY_HZ_MS);
        expect(world.time.tickCount).toBe(3);
    });

    test("a world without a renderer ticks on the fallback's intervals at the tick rate", () => {
        const {world, display, fallback} = displayWorld(SIXTY_HZ_MS);
        world.renderers.remove(GPU_RENDERER);
        world.startLoop();
        expect([fallback.pacing, display.waiting]).toEqual([intervalPacing(MS_PER_SECOND / DEFAULT_TICK_RATE), 0]);
    });
});
