import {RENDER_RATE_HZ} from "./renderRate";

const TWO_PI = 2 * Math.PI;
const DOUBLE = 2;

export function toneLevel(samples: Float32Array, hz: number, rateHz: number = RENDER_RATE_HZ): number {
    let real = 0, imaginary = 0, windowTotal = 0;
    for (let i = 0; i < samples.length; i++) {
        const window = 1 - Math.cos(TWO_PI * i / samples.length), angle = TWO_PI * hz * i / rateHz;
        real += window * samples[i] * Math.cos(angle);
        imaginary += window * samples[i] * Math.sin(angle);
        windowTotal += window;
    }
    return DOUBLE * Math.hypot(real, imaginary) / windowTotal;
}
