import {describe, expect, test} from "../testing/harness";
import {FrameLoop, MAX_FRAME_DELTA_MS, snapToWholeTicks, TICK_SNAP_TOLERANCE_MS} from "./frameLoop";
import type {FrameAdvance} from "./frameLoop";
import {MS_PER_SECOND} from "../math/units";

const TICK_RATE = 60;
const TICK_MS = MS_PER_SECOND / TICK_RATE;
const ROUND_TICK_MS = 10;
const MAX_TICKS_PER_FRAME = 5;
const UNSNAPPED_MS = TICK_SNAP_TOLERANCE_MS + 0.5;
const START_MS = 1000;
const ALPHA_DIGITS = 6;

function loopStartedAt(startMs: number, tickMs: number = TICK_MS, maxTicksPerFrame: number = MAX_TICKS_PER_FRAME): FrameLoop {
    const loop = new FrameLoop(tickMs, maxTicksPerFrame);
    loop.start(startMs);
    return loop;
}

function advanceBy(loop: FrameLoop, clock: {nowMs: number}, deltaMs: number): FrameAdvance {
    clock.nowMs += deltaMs;
    return loop.advance(clock.nowMs);
}

describe("FrameLoop", () => {
    const cases: readonly (readonly [string, number, readonly number[], readonly number[], number])[] = [
        ["a frame one tick long runs exactly one tick and carries nothing", TICK_MS, [TICK_MS], [1], 0],
        ["a frame shorter than a tick runs none and carries its time", ROUND_TICK_MS, [4], [0], 0.4],
        ["short frames add up to ticks at the tick rate", ROUND_TICK_MS, [4, 4, 4, 4, 4], [0, 0, 1, 0, 1], 0],
        ["a frame several ticks long runs them all and carries the rest", ROUND_TICK_MS, [37], [3], 0.7],
        ["jitter within the snap tolerance runs one tick a frame, with no drift", TICK_MS, [-0.9, 0.8, -0.5, 0.95, -0.95, 0.3, -0.7, 0.9].map(jitterMs => TICK_MS + jitterMs), Array(8).fill(1), 0],
        ["frames near a whole number of ticks snap to it", TICK_MS, [2 * TICK_MS + 0.6, 2 * TICK_MS - 0.6, 3 * TICK_MS - 0.2], [2, 2, 3], 0],
        ["a frame off by more than the tolerance is not snapped", TICK_MS, [TICK_MS + UNSNAPPED_MS], [1], UNSNAPPED_MS / TICK_MS],
        ["ticks past the catch-up cap are dropped, not owed to later frames", ROUND_TICK_MS, [73, ROUND_TICK_MS], [MAX_TICKS_PER_FRAME, 1], 0.3],
        ["a clock that goes backwards counts as no time", ROUND_TICK_MS, [-5], [0], 0],
    ];
    for (const [name, tickMs, frameDeltasMs, ticks, carriedAlpha] of cases) {
        test(name, () => {
            const loop = loopStartedAt(START_MS, tickMs);
            const clock = {nowMs: START_MS};
            const advances = frameDeltasMs.map(deltaMs => advanceBy(loop, clock, deltaMs));
            expect(advances.map(advance => advance.ticks)).toEqual(ticks);
            expect(advances[advances.length - 1].alpha).toBeCloseTo(carriedAlpha, ALPHA_DIGITS);
            advances.forEach((advance, frame) => expect(advance.frameDeltaMs).toBeCloseTo(Math.max(frameDeltasMs[frame], 0), ALPHA_DIGITS));
        });
    }

    test("snapping stays a small fraction of a fast tick", () => {
        const fastTickMs = 1;
        expect(snapToWholeTicks(16.6, fastTickMs)).toBe(16.6);
        expect(snapToWholeTicks(16.6, TICK_MS)).toBe(TICK_MS);
    });

    test("a frame longer than the maximum frame delta counts as the maximum", () => {
        const loop = loopStartedAt(START_MS, ROUND_TICK_MS, Number.POSITIVE_INFINITY);
        const advance = loop.advance(START_MS + 10 * MS_PER_SECOND);
        expect(advance.frameDeltaMs).toBe(MAX_FRAME_DELTA_MS);
        expect(advance.ticks).toBe(MAX_FRAME_DELTA_MS / ROUND_TICK_MS);
    });

    test("restarting forgets the carried time", () => {
        const loop = loopStartedAt(START_MS, ROUND_TICK_MS);
        loop.advance(START_MS + 7);
        loop.start(START_MS + 100);
        const advance = loop.advance(START_MS + 105);
        expect(advance.ticks).toBe(0);
        expect(advance.alpha).toBeCloseTo(0.5, ALPHA_DIGITS);
    });

    test("reconfiguring the tick keeps the carried time", () => {
        const loop = loopStartedAt(START_MS, ROUND_TICK_MS);
        loop.advance(START_MS + 7);
        loop.configure(ROUND_TICK_MS / 2, MAX_TICKS_PER_FRAME);
        const advance = loop.advance(START_MS + 10);
        expect(advance.ticks).toBe(2);
        expect([loop.tickDeltaMs, loop.maxTicksPerFrame]).toEqual([ROUND_TICK_MS / 2, MAX_TICKS_PER_FRAME]);
    });

    test("a second at the tick rate runs as many ticks as the rate, whatever the frame rate", () => {
        for (const frameRate of [30, 60, 144, 1000]) {
            const loop = loopStartedAt(START_MS);
            const clock = {nowMs: START_MS};
            let ticks = 0;
            for (let frame = 0; frame < frameRate; frame++) ticks += advanceBy(loop, clock, MS_PER_SECOND / frameRate).ticks;
            expect(ticks).toBe(TICK_RATE);
        }
    });
});
