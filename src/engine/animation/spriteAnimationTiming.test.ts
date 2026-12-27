import {describe, expect, test} from "../testing/harness";
import {Color} from "../rendering/color";
import {SpriteImage} from "../rendering/2d/spriteImage";
import {LoopMode} from "./loopMode";
import {SpriteAnimationClip} from "./spriteAnimation";
import {clipCycleMs, clipFrameAt, isClipFinished, wrappedClipTimeMs} from "./spriteAnimationTiming";

const FORWARD = 1;
const BACKWARD = -1;
const HELD = 0;

function clipOf(loop: LoopMode, frameDurationsMs: readonly number[]): SpriteAnimationClip {
    return new SpriteAnimationClip("clip", frameDurationsMs.map((_, index) => SpriteImage.solid(1, 1, Color.rgb(0, 0, index))), frameDurationsMs, loop);
}

const CYCLES: readonly (readonly [string, LoopMode, readonly number[], number, readonly (readonly [timeMs: number, wrappedMs: number, frame: number])[]])[] = [
    ["Loop starts each frame where the previous one ends and wraps both ways", LoopMode.Loop, [100, 50, 200], 350,
        [[0, 0, 0], [99.9, 99.9, 0], [100, 100, 1], [149, 149, 1], [150, 150, 2], [349, 349, 2], [350, 0, 0], [450, 100, 1], [1050, 0, 0], [-50, 300, 2], [-230, 120, 1], [-350, 0, 0]]],
    ["PingPong with unequal durations plays forward then back without repeating the end frames", LoopMode.PingPong, [10, 20, 30, 40], 150,
        [[0, 0, 0], [10, 10, 1], [30, 30, 2], [60, 60, 3], [99, 99, 3], [100, 100, 2], [129, 129, 2], [130, 130, 1], [149, 149, 1], [150, 0, 0], [210, 60, 3], [-10, 140, 1], [-40, 110, 2], [-60, 90, 3]]],
    ["two-frame PingPong alternates like a loop", LoopMode.PingPong, [10, 20], 30, [[0, 0, 0], [10, 10, 1], [30, 0, 0], [40, 10, 1]]],
    ["single-frame PingPong cycles over its one frame", LoopMode.PingPong, [100], 100, [[99, 99, 0], [100, 0, 0], [250, 50, 0], [-30, 70, 0]]],
    ["Once clamps to the clip and holds the last frame", LoopMode.Once, [100, 100], 200, [[-5, 0, 0], [150, 150, 1], [200, 200, 1], [1000, 200, 1]]],
];

describe("sprite animation timing", () => {
    for (const [name, loop, frameDurationsMs, cycleMs, samples] of CYCLES) {
        test(name, () => {
            const clip = clipOf(loop, frameDurationsMs);
            expect(clipCycleMs(clip)).toBe(cycleMs);
            expect(samples.map(([timeMs]) => {
                const wrappedMs = wrappedClipTimeMs(clip, timeMs);
                return [timeMs, Math.round(wrappedMs * 10) / 10, clipFrameAt(clip, wrappedMs)];
            })).toEqual(samples);
        });
    }

    test("Once finishes at the end going forward and at the start going backward; looping clips never finish", () => {
        const finished = (loop: LoopMode, timeMs: number) => [FORWARD, HELD, BACKWARD].map(speed => isClipFinished(clipOf(loop, [100, 100]), timeMs, speed));
        expect([0, 1, 199, 200].map(timeMs => finished(LoopMode.Once, timeMs))).toEqual([[false, false, true], [false, false, false], [false, false, false], [true, false, false]]);
        for (const loop of [LoopMode.Loop, LoopMode.PingPong]) expect([finished(loop, 0), finished(loop, 200)]).toEqual([[false, false, false], [false, false, false]]);
    });

    test("a clip needs frames, one duration per frame, and finite positive durations", () => {
        const frame = SpriteImage.solid(1, 1, Color.BLACK);
        expect(() => new SpriteAnimationClip("empty", [], [], LoopMode.Loop)).toThrow(`SpriteAnimationClip "empty": needs at least one frame`);
        expect(() => new SpriteAnimationClip("short", [frame, frame], [100], LoopMode.Loop)).toThrow(`SpriteAnimationClip "short": has 2 frames but 1 frame durations`);
        expect(() => new SpriteAnimationClip("zero", [frame], [0], LoopMode.Loop)).toThrow(`SpriteAnimationClip "zero": frame duration 0 must be a finite number of ms > 0, got 0`);
        expect(() => new SpriteAnimationClip("nan", [frame, frame], [1, Number.NaN], LoopMode.Loop)).toThrow(`SpriteAnimationClip "nan": frame duration 1 must be a finite number of ms > 0, got NaN`);
        expect(Object.isFrozen(new SpriteAnimationClip("ok", [frame], [1], LoopMode.Once))).toBe(true);
    });
});
