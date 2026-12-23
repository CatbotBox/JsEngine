import {describe, expect, test} from "../../src/engine/testing/harness";
import {excerptOf, fromFirstLoudMoment} from "./recordings";
import {RENDER_RATE_HZ, samplesIn} from "./renderRate";
import {StereoBuffer} from "./stereoBuffer";
import {toneLevel} from "./toneLevel";

const TONE_HZ = 440;
const QUIET_SECONDS = 0.5;
const HALF_LOUD = 0.5;

function toneAfterSilence(): StereoBuffer {
    const silent = samplesIn(QUIET_SECONDS);
    return StereoBuffer.duplicating(Float32Array.from({length: 2 * silent}, (_, i) => i < silent ? 0 : Math.sin(2 * Math.PI * TONE_HZ * i / RENDER_RATE_HZ)));
}

describe("recordings", () => {
    test("an excerpt starts where it was asked to and fades to silence", () => {
        const part = excerptOf(toneAfterSilence(), {from: 0.6, seconds: 0.2, fadeSeconds: 0.05});
        expect(part.length).toBe(samplesIn(0.2));
        expect(part.left.subarray(0, samplesIn(0.02)).some(sample => Math.abs(sample) > HALF_LOUD * part.peak())).toBe(true);
        expect(Math.abs(part.left[part.length - 1])).toBeLessThan(0.001 * part.peak());
    });

    test("a slowed excerpt is longer and lower", () => {
        const part = excerptOf(toneAfterSilence(), {from: 0.6, seconds: 0.2, fadeSeconds: 0.05, speed: 0.5}).left;
        expect(Math.abs(part.length - samplesIn(0.4))).toBeLessThan(3);
        expect(toneLevel(part, TONE_HZ)).toBeLessThan(0.02 * toneLevel(part, TONE_HZ / 2));
    });

    test("the silence before the first loud moment goes", () => {
        const sound = fromFirstLoudMoment(toneAfterSilence(), HALF_LOUD);
        expect(Math.abs(sound.length - samplesIn(QUIET_SECONDS))).toBeLessThan(samplesIn(0.03));
    });
});
