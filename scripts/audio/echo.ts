import {RENDER_RATE_HZ} from "./renderRate";
import {StereoBuffer} from "./stereoBuffer";

export interface EchoSettings {
    readonly delaySteps: number;
    readonly feedback: number;
    readonly dampingHz: number;
}

const PASSES_FOR_LOOP = 3;
const TWO_PI = 2 * Math.PI;
const FULL = 1;
const SILENCE = 0;
const HALF = 0.5;

export function loopedPingPong(send: StereoBuffer, delaySamples: number, echo: EchoSettings): StereoBuffer {
    const wet = new StereoBuffer(send.length), length = send.length, smoothing = FULL - Math.exp(-TWO_PI * echo.dampingHz / RENDER_RATE_HZ);
    let dampedLeft = SILENCE, dampedRight = SILENCE;
    for (let pass = 0; pass < PASSES_FOR_LOOP; pass++) {
        for (let i = 0; i < length; i++) {
            const source = (i - delaySamples + length) % length;
            dampedLeft += smoothing * (HALF * (send.left[source] + send.right[source]) + echo.feedback * wet.right[source] - dampedLeft);
            dampedRight += smoothing * (wet.left[source] - dampedRight);
            wet.left[i] = dampedLeft;
            wet.right[i] = dampedRight;
        }
    }
    return wet;
}
