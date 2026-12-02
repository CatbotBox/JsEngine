import {describe, expect, test} from "../testing/harness";
import {LoopMode} from "./loopMode";
import {advanceTween} from "./tweenClock";
import {TweenPosition} from "./tweenPosition";
import {isTweenComplete, tweenProgress} from "./tweenTiming";

const DURATION_MS = 1000;
const DELAY_MS = 400;
const NO_DELAY_MS = 0;
const ZERO_DURATION_MS = 0;
const QUARTER_MS = 250;
const HALF_MS = 500;
const STEP_MS = 100;
const PAUSED_SPEED = 0;
const REWIND_SPEED = -1;
const DOUBLE_SPEED = 2;
const JUST_BEFORE_END_MS = 999;
const JUST_BEFORE_DELAY_MS = 399;
const TWO_DURATIONS_MS = 2000;
const LONG_AFTER_END_MS = 10000;
const UNEVEN_ELAPSED_MS = 333.3;
const UNEVEN_STEPS_MS = [16.666666666666668, 16.7, 0.1, 33.3];
const THREE_STEPS_MS = 300;
const TWO_STEPS_MS = 200;

describe("tweenProgress and isTweenComplete", () => {
    test("Once rises linearly, clamps at 1 and completes at its duration", () => {
        expect(tweenProgress(QUARTER_MS, NO_DELAY_MS, DURATION_MS, LoopMode.Once)).toBe(0.25);
        expect(tweenProgress(DURATION_MS, NO_DELAY_MS, DURATION_MS, LoopMode.Once)).toBe(1);
        expect(tweenProgress(LONG_AFTER_END_MS, NO_DELAY_MS, DURATION_MS, LoopMode.Once)).toBe(1);
        expect(isTweenComplete(JUST_BEFORE_END_MS, NO_DELAY_MS, DURATION_MS, LoopMode.Once)).toBe(false);
        expect(isTweenComplete(DURATION_MS, NO_DELAY_MS, DURATION_MS, LoopMode.Once)).toBe(true);
    });

    test("Once without a delay is elapsed / duration bit for bit", () => {
        expect(Object.is(tweenProgress(UNEVEN_ELAPSED_MS, NO_DELAY_MS, DURATION_MS, LoopMode.Once), UNEVEN_ELAPSED_MS / DURATION_MS)).toBe(true);
    });

    test("a delay holds progress at 0, then starts, and completion includes the delay", () => {
        expect(tweenProgress(JUST_BEFORE_DELAY_MS, DELAY_MS, DURATION_MS, LoopMode.Once)).toBe(0);
        expect(tweenProgress(DELAY_MS, DELAY_MS, DURATION_MS, LoopMode.Once)).toBe(0);
        expect(tweenProgress(DELAY_MS + HALF_MS, DELAY_MS, DURATION_MS, LoopMode.Once)).toBe(0.5);
        expect(isTweenComplete(DURATION_MS, DELAY_MS, DURATION_MS, LoopMode.Once)).toBe(false);
        expect(isTweenComplete(DELAY_MS + DURATION_MS, DELAY_MS, DURATION_MS, LoopMode.Once)).toBe(true);
    });

    test("Loop wraps back to 0 every duration and never completes", () => {
        expect(tweenProgress(QUARTER_MS, NO_DELAY_MS, DURATION_MS, LoopMode.Loop)).toBe(0.25);
        expect(tweenProgress(DURATION_MS, NO_DELAY_MS, DURATION_MS, LoopMode.Loop)).toBe(0);
        expect(tweenProgress(TWO_DURATIONS_MS + QUARTER_MS, NO_DELAY_MS, DURATION_MS, LoopMode.Loop)).toBe(0.25);
        expect(isTweenComplete(LONG_AFTER_END_MS, NO_DELAY_MS, DURATION_MS, LoopMode.Loop)).toBe(false);
    });

    test("PingPong goes to 1 over one duration, back to 0 over the next, repeats and never completes", () => {
        const at = (elapsedMs: number) => tweenProgress(elapsedMs, NO_DELAY_MS, DURATION_MS, LoopMode.PingPong);
        expect([at(0), at(QUARTER_MS), at(DURATION_MS), at(DURATION_MS + QUARTER_MS), at(TWO_DURATIONS_MS), at(TWO_DURATIONS_MS + QUARTER_MS)])
            .toEqual([0, 0.25, 1, 0.75, 0, 0.25]);
        expect(isTweenComplete(LONG_AFTER_END_MS, NO_DELAY_MS, DURATION_MS, LoopMode.PingPong)).toBe(false);
    });

    test("a zero duration is at 1 and complete once the delay has passed", () => {
        expect(tweenProgress(0, NO_DELAY_MS, ZERO_DURATION_MS, LoopMode.Once)).toBe(1);
        expect(tweenProgress(JUST_BEFORE_DELAY_MS, DELAY_MS, ZERO_DURATION_MS, LoopMode.Once)).toBe(0);
        expect(tweenProgress(DELAY_MS, DELAY_MS, ZERO_DURATION_MS, LoopMode.Loop)).toBe(1);
        expect(isTweenComplete(0, NO_DELAY_MS, ZERO_DURATION_MS, LoopMode.Once)).toBe(true);
        expect(isTweenComplete(JUST_BEFORE_DELAY_MS, DELAY_MS, ZERO_DURATION_MS, LoopMode.Once)).toBe(false);
    });
});

describe("advanceTween", () => {
    test("adds the step scaled by speed and reports whether the tween is past its delay", () => {
        const tween = new TweenPosition();
        tween.delayMs = DELAY_MS;
        tween.speed = DOUBLE_SPEED;
        expect(advanceTween(tween, STEP_MS)).toBe(false);
        expect(tween.elapsedMs).toBe(DOUBLE_SPEED * STEP_MS);
        expect(advanceTween(tween, STEP_MS)).toBe(true);
        expect(tween.elapsedMs).toBe(DELAY_MS);
    });

    test("speed 1 keeps elapsed equal to the summed steps bit for bit", () => {
        const tween = new TweenPosition();
        let summedMs = 0;
        for (const stepMs of UNEVEN_STEPS_MS) {
            advanceTween(tween, stepMs);
            summedMs += stepMs;
        }
        expect(Object.is(tween.elapsedMs, summedMs)).toBe(true);
    });

    test("speed 0 pauses", () => {
        const tween = new TweenPosition();
        advanceTween(tween, STEP_MS);
        tween.speed = PAUSED_SPEED;
        advanceTween(tween, STEP_MS);
        expect(tween.elapsedMs).toBe(STEP_MS);
    });

    test("a negative speed rewinds and clamps at 0", () => {
        const tween = new TweenPosition();
        advanceTween(tween, THREE_STEPS_MS);
        tween.speed = REWIND_SPEED;
        advanceTween(tween, STEP_MS);
        expect(tween.elapsedMs).toBe(TWO_STEPS_MS);
        advanceTween(tween, HALF_MS);
        expect(tween.elapsedMs).toBe(0);
    });

    test("a finished tween does not advance", () => {
        const tween = new TweenPosition();
        tween.finished = true;
        expect(advanceTween(tween, STEP_MS)).toBe(false);
        expect(tween.elapsedMs).toBe(0);
    });
});
