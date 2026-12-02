import {describe, expect, test} from "../testing/harness";
import {SpriteImage} from "../rendering/2d/spriteImage";
import {LoopMode} from "./loopMode";
import {SpriteAnimationClip} from "./spriteAnimation";
import {clipCycleMs, clipFrameAt, isClipFinished, wrappedClipTimeMs} from "./spriteAnimationTiming";

const FORWARD = 1;
const BACKWARD = -1;
const HELD = 0;

function clipOf(loop: LoopMode, frameDurationsMs: readonly number[]): SpriteAnimationClip {
    return new SpriteAnimationClip("clip", frameDurationsMs.map((_, index) => SpriteImage.solid(1, 1, index)), frameDurationsMs, loop);
}

function framesAt(clip: SpriteAnimationClip, timesMs: readonly number[]): number[] {
    return timesMs.map(timeMs => clipFrameAt(clip, wrappedClipTimeMs(clip, timeMs)));
}

describe("sprite animation timing", () => {
    test("a clip's duration is the sum of its frame durations", () => {
        expect(clipOf(LoopMode.Loop, [100, 50, 200]).durationMs).toBe(350);
    });

    test("frames follow variable durations, each starting where the previous one ends", () => {
        const clip = clipOf(LoopMode.Loop, [100, 50, 200]);
        expect([0, 99.9, 100, 149, 150, 349].map(timeMs => clipFrameAt(clip, timeMs))).toEqual([0, 0, 1, 1, 2, 2]);
    });

    test("Loop wraps past the end back to the first frame", () => {
        const clip = clipOf(LoopMode.Loop, [100, 50, 200]);
        expect(clipCycleMs(clip)).toBe(350);
        expect([350, 450, 700, 1050].map(timeMs => wrappedClipTimeMs(clip, timeMs))).toEqual([0, 100, 0, 0]);
        expect(framesAt(clip, [350, 450, 500])).toEqual([0, 1, 2]);
    });

    test("negative times wrap backwards into the cycle", () => {
        const loop = clipOf(LoopMode.Loop, [100, 50, 200]);
        expect(wrappedClipTimeMs(loop, -50)).toBe(300);
        expect(wrappedClipTimeMs(loop, -350)).toBe(0);
        expect(framesAt(loop, [-50, -230, -260])).toEqual([2, 1, 0]);
        const pingPong = clipOf(LoopMode.PingPong, [10, 20, 30, 40]);
        expect(wrappedClipTimeMs(pingPong, -10)).toBe(140);
        expect(framesAt(pingPong, [-10, -40, -60])).toEqual([1, 2, 3]);
    });

    test("PingPong with unequal durations plays forward then back without repeating the end frames", () => {
        const clip = clipOf(LoopMode.PingPong, [10, 20, 30, 40]);
        expect(clipCycleMs(clip)).toBe(150);
        expect(framesAt(clip, [0, 10, 30, 60, 100, 130, 150, 160, 180, 210])).toEqual([0, 1, 2, 3, 2, 1, 0, 1, 2, 3]);
        expect(framesAt(clip, [99, 129, 149])).toEqual([3, 2, 1]);
    });

    test("two-frame PingPong alternates like a loop", () => {
        const clip = clipOf(LoopMode.PingPong, [10, 20]);
        expect(clipCycleMs(clip)).toBe(30);
        expect(framesAt(clip, [0, 10, 30, 40])).toEqual([0, 1, 0, 1]);
    });

    test("single-frame PingPong cycles over its one frame", () => {
        const clip = clipOf(LoopMode.PingPong, [100]);
        expect(clipCycleMs(clip)).toBe(100);
        expect(wrappedClipTimeMs(clip, 250)).toBe(50);
        expect(framesAt(clip, [0, 99, 100, 250, -30])).toEqual([0, 0, 0, 0, 0]);
    });

    test("Once clamps to the clip and holds the last frame", () => {
        const clip = clipOf(LoopMode.Once, [100, 100]);
        expect(clipCycleMs(clip)).toBe(200);
        expect([-5, 0, 150, 200, 250].map(timeMs => wrappedClipTimeMs(clip, timeMs))).toEqual([0, 0, 150, 200, 200]);
        expect(framesAt(clip, [-5, 150, 200, 1000])).toEqual([0, 1, 1, 1]);
    });

    test("Once finishes at the end going forward and at the start going backward", () => {
        const clip = clipOf(LoopMode.Once, [100, 100]);
        expect(isClipFinished(clip, 200, FORWARD)).toBe(true);
        expect(isClipFinished(clip, 199, FORWARD)).toBe(false);
        expect(isClipFinished(clip, 0, FORWARD)).toBe(false);
        expect(isClipFinished(clip, 0, BACKWARD)).toBe(true);
        expect(isClipFinished(clip, 1, BACKWARD)).toBe(false);
        expect(isClipFinished(clip, 200, BACKWARD)).toBe(false);
        expect(isClipFinished(clip, 200, HELD)).toBe(false);
        expect(isClipFinished(clip, 0, HELD)).toBe(false);
    });

    test("looping clips never finish", () => {
        expect(isClipFinished(clipOf(LoopMode.Loop, [100]), 100, FORWARD)).toBe(false);
        expect(isClipFinished(clipOf(LoopMode.PingPong, [100, 100]), 0, BACKWARD)).toBe(false);
    });

    test("a clip needs frames, one duration per frame, and finite positive durations", () => {
        const frame = SpriteImage.solid(1, 1, 0);
        expect(() => new SpriteAnimationClip("empty", [], [], LoopMode.Loop)).toThrow(`SpriteAnimationClip "empty": needs at least one frame`);
        expect(() => new SpriteAnimationClip("short", [frame, frame], [100], LoopMode.Loop)).toThrow(`SpriteAnimationClip "short": has 2 frames but 1 frame durations`);
        expect(() => new SpriteAnimationClip("zero", [frame], [0], LoopMode.Loop)).toThrow(`SpriteAnimationClip "zero": frame duration 0 must be a finite number of ms > 0, got 0`);
        expect(() => new SpriteAnimationClip("nan", [frame, frame], [1, Number.NaN], LoopMode.Loop)).toThrow(`SpriteAnimationClip "nan": frame duration 1 must be a finite number of ms > 0, got NaN`);
        expect(Object.isFrozen(new SpriteAnimationClip("ok", [frame], [1], LoopMode.Once))).toBe(true);
    });
});
