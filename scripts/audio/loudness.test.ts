import {describe, expect, test} from "../../src/engine/testing/harness";
import {integratedLoudness, loudestMoment, SILENT_LUFS} from "./loudness";
import {RENDER_RATE_HZ} from "./renderRate";
import {StereoBuffer} from "./stereoBuffer";

const CALIBRATION_HZ = 997;

function sine(gain: number, seconds: number): Float32Array {
    return Float32Array.from({length: seconds * RENDER_RATE_HZ}, (_, i) => gain * Math.sin(2 * Math.PI * CALIBRATION_HZ * i / RENDER_RATE_HZ));
}

describe("loudness", () => {
    test("a full-scale 997 Hz tone in both channels reads 0 LUFS and a tenth of it 20 less", () => {
        expect(integratedLoudness(StereoBuffer.duplicating(sine(1, 3)))).toBeCloseTo(0, 1);
        expect(integratedLoudness(StereoBuffer.duplicating(sine(0.1, 3)))).toBeCloseTo(-20, 1);
    });

    test("pauses do not lower the integrated loudness, and silence has none", () => {
        const pausing = new StereoBuffer(8 * RENDER_RATE_HZ);
        pausing.left.set(sine(0.1, 3));
        pausing.right.set(sine(0.1, 3));
        expect(integratedLoudness(pausing)).toBeCloseTo(-20.1, 0);
        expect(loudestMoment(pausing)).toBeCloseTo(-20, 1);
        expect(integratedLoudness(new StereoBuffer(RENDER_RATE_HZ))).toBe(SILENT_LUFS);
    });
});
