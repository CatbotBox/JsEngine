import {describe, expect, test} from "../../src/engine/testing/harness";
import {WrapsAround} from "./dynamics";
import {RENDER_RATE_HZ} from "./renderRate";
import {resampled} from "./resampler";
import {toneLevel} from "./toneLevel";

const LOW_RATE_HZ = 32000;

function sine(hz: number): Float32Array {
    return Float32Array.from({length: RENDER_RATE_HZ}, (_, i) => Math.sin(2 * Math.PI * hz * i / RENDER_RATE_HZ));
}

describe("resampled", () => {
    test("keeps the length in seconds and the level of tones the new rate can hold", () => {
        const samples = resampled(sine(5000), LOW_RATE_HZ, WrapsAround.No);
        expect(samples.length).toBe(LOW_RATE_HZ);
        expect(toneLevel(samples, 5000, LOW_RATE_HZ)).toBeCloseTo(1, 2);
    });

    test("removes tones the new rate would fold back", () => {
        expect(toneLevel(resampled(sine(19000), LOW_RATE_HZ, WrapsAround.No), LOW_RATE_HZ - 19000, LOW_RATE_HZ)).toBeLessThan(0.002);
    });

    test("a loop still joins", () => {
        const loop = resampled(sine(100), LOW_RATE_HZ, WrapsAround.Yes);
        expect(loop[0] - loop[loop.length - 1]).toBeCloseTo(loop[1] - loop[0], 3);
    });
});
