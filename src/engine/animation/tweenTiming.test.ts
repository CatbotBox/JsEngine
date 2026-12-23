import {describe, expect, test} from "../testing/harness";
import {LoopMode} from "./loopMode";
import {advanceTween} from "./tweenClock";
import {TweenPosition} from "./tweenPosition";
import {isTweenComplete, tweenProgress} from "./tweenTiming";

const DURATION_MS = 1000;
const DELAY_MS = 400;
const STEP_MS = 100;
const UNEVEN_STEPS_MS = [16.666666666666668, 16.7, 0.1, 33.3];

const COMPLETE = true, RUNNING = false;
type Sample = readonly [elapsedMs: number, progress: number, complete: boolean];
const TIMELINES: readonly (readonly [string, LoopMode, number, number, readonly Sample[]])[] = [
    ["Once rises linearly, clamps at 1 and completes at its duration", LoopMode.Once, 0, DURATION_MS,
        [[250, 0.25, RUNNING], [333.3, 333.3 / DURATION_MS, RUNNING], [999, 0.999, RUNNING], [1000, 1, COMPLETE], [10000, 1, COMPLETE]]],
    ["a delay holds progress at 0, and completion includes it", LoopMode.Once, DELAY_MS, DURATION_MS,
        [[399, 0, RUNNING], [400, 0, RUNNING], [900, 0.5, RUNNING], [1000, 0.6, RUNNING], [1400, 1, COMPLETE]]],
    ["Loop wraps back to 0 every duration and never completes", LoopMode.Loop, 0, DURATION_MS,
        [[250, 0.25, RUNNING], [1000, 0, RUNNING], [2250, 0.25, RUNNING]]],
    ["PingPong goes to 1 over one duration and back over the next, and never completes", LoopMode.PingPong, 0, DURATION_MS,
        [[0, 0, RUNNING], [250, 0.25, RUNNING], [1000, 1, RUNNING], [1250, 0.75, RUNNING], [2000, 0, RUNNING], [2250, 0.25, RUNNING]]],
    ["a zero duration is at 1 and complete once the delay has passed", LoopMode.Once, DELAY_MS, 0,
        [[399, 0, RUNNING], [400, 1, COMPLETE]]],
    ["a zero duration loop stays at 1", LoopMode.Loop, 0, 0, [[0, 1, RUNNING]]],
];

describe("tweenProgress and isTweenComplete", () => {
    for (const [name, loop, delayMs, durationMs, samples] of TIMELINES) {
        test(name, () => {
            expect(samples.map(([elapsedMs]) => [elapsedMs, tweenProgress(elapsedMs, delayMs, durationMs, loop), isTweenComplete(elapsedMs, delayMs, durationMs, loop)])).toEqual(samples);
        });
    }
});

function tweenWith(changes: Partial<TweenPosition>): TweenPosition {
    return Object.assign(new TweenPosition(), changes);
}

describe("advanceTween", () => {
    test("adds the step scaled by speed and reports whether the tween is past its delay", () => {
        const tween = tweenWith({delayMs: DELAY_MS, speed: 2});
        expect([advanceTween(tween, STEP_MS), tween.elapsedMs]).toEqual([false, 200]);
        expect([advanceTween(tween, STEP_MS), tween.elapsedMs]).toEqual([true, 400]);
    });

    test("speed 1 keeps elapsed equal to the summed steps bit for bit", () => {
        const tween = new TweenPosition();
        for (const stepMs of UNEVEN_STEPS_MS) advanceTween(tween, stepMs);
        expect(tween.elapsedMs).toBe(UNEVEN_STEPS_MS.reduce((sum, stepMs) => sum + stepMs, 0));
    });

    test("speed 0 pauses, a negative speed rewinds to 0 at most, and a finished tween stays", () => {
        const elapsedAfterStep = (changes: Partial<TweenPosition>) => {
            const tween = tweenWith({elapsedMs: 150, ...changes});
            advanceTween(tween, STEP_MS);
            return tween.elapsedMs;
        };
        expect([elapsedAfterStep({speed: 0}), elapsedAfterStep({speed: -1}), elapsedAfterStep({speed: -2}), elapsedAfterStep({finished: true})]).toEqual([150, 50, 0, 150]);
        expect(advanceTween(tweenWith({finished: true}), STEP_MS)).toBe(false);
    });
});
