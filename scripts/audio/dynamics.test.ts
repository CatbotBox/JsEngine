import {describe, expect, test} from "../../src/engine/testing/harness";
import {duckUnder, limitPeaks, WrapsAround} from "./dynamics";
import {RENDER_RATE_HZ} from "./renderRate";
import {StereoBuffer} from "./stereoBuffer";

const CEILING = 0.8;

function loudTone(gain: number): StereoBuffer {
    return StereoBuffer.duplicating(Float32Array.from({length: RENDER_RATE_HZ}, (_, i) => (i > 20000 && i < 24000 ? gain : 0.5) * Math.sin(2 * Math.PI * 220 * i / RENDER_RATE_HZ)));
}

describe("limitPeaks", () => {
    test("holds every sample under the ceiling and leaves quiet parts alone", () => {
        for (const wraps of [WrapsAround.Yes, WrapsAround.No]) {
            const tone = loudTone(2), untouched = tone.left[5000];
            limitPeaks(tone, CEILING, wraps);
            expect(tone.peak()).toBeLessThan(CEILING + 0.001);
            expect(tone.left[5000]).toBeCloseTo(untouched, 2);
        }
    });

    test("does nothing to a sound under the ceiling", () => {
        const tone = loudTone(0.6), before = tone.left.slice();
        limitPeaks(tone, CEILING, WrapsAround.No);
        expect(tone.left).toEqual(before);
    });
});

describe("duckUnder", () => {
    test("dips on the hit, recovers after it and wraps over the loop end", () => {
        const steady = StereoBuffer.duplicating(new Float32Array(RENDER_RATE_HZ).fill(1));
        duckUnder(steady, [0], {depth: 0.5, recoverSeconds: 0.05});
        expect(steady.left[0]).toBeCloseTo(0.5, 2);
        expect(steady.left[RENDER_RATE_HZ / 2]).toBe(1);
        expect(steady.left[RENDER_RATE_HZ - 1]).toBeLessThan(0.6);
    });
});
