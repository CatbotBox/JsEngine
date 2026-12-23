import {describe, expect, test} from "../../src/engine/testing/harness";
import {loopedReflections, withReflections} from "./reflections";
import {samplesIn} from "./renderRate";
import {StereoBuffer} from "./stereoBuffer";

const WALL = [{seconds: 0.05, gain: 0.5, dampingHz: 15000, pan: 0}];
const LENGTH = samplesIn(0.1);

function clickAt(sample: number): StereoBuffer {
    const buffer = new StereoBuffer(LENGTH);
    buffer.left[sample] = 1;
    buffer.right[sample] = 1;
    return buffer;
}

function loudestSample(samples: Float32Array): number {
    return samples.reduce((best, value, index) => Math.abs(value) > Math.abs(samples[best]) ? index : best, 0);
}

describe("reflections", () => {
    test("a wall answers later and quieter, and the sound itself stays", () => {
        const heard = withReflections(clickAt(0), WALL), answer = heard.left.slice(samplesIn(0.04));
        expect(heard.left[0]).toBe(1);
        expect(Math.abs(loudestSample(answer) + samplesIn(0.04) - samplesIn(0.05)) <= 2).toBe(true);
        expect(Math.max(...answer) < 0.5).toBe(true);
    });

    test("in a loop the answer to the end is heard at the start", () => {
        const heard = loopedReflections(clickAt(samplesIn(0.08)), WALL);
        expect(Math.abs(loudestSample(heard.left) - samplesIn(0.03)) <= 2).toBe(true);
    });
});
