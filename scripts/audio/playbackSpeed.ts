import {StereoBuffer} from "./stereoBuffer";

const HALF = 0.5;
const SECOND_POINT = 1;
const THIRD_POINT = 2;
const HERMITE_WIDE = 1.5;
const HERMITE_NEAR = 2.5;
const HERMITE_DOUBLE = 2;

function between(samples: Float32Array, position: number): number {
    const whole = Math.floor(position), t = position - whole, here = samples[whole] ?? 0, before = samples[whole - 1] ?? here, next = samples[whole + SECOND_POINT] ?? 0, after = samples[whole + THIRD_POINT] ?? 0;
    const slope = HALF * (next - before), curve = before - HERMITE_NEAR * here + HERMITE_DOUBLE * next - HALF * after, bend = HALF * (after - before) + HERMITE_WIDE * (here - next);
    return ((bend * t + curve) * t + slope) * t + here;
}

export function atSpeed(source: StereoBuffer, speed: number): StereoBuffer {
    const played = new StereoBuffer(Math.floor(source.length / speed));
    for (let i = 0; i < played.length; i++) {
        played.left[i] = between(source.left, i * speed);
        played.right[i] = between(source.right, i * speed);
    }
    return played;
}
