import type {StereoBuffer} from "./stereoBuffer";

export function stepBetween({left, right}: StereoBuffer, from: number, to: number): number {
    return Math.max(Math.abs(left[to] - left[from]), Math.abs(right[to] - right[from]));
}

export function loopJoinStep(buffer: StereoBuffer): number {
    return stepBetween(buffer, buffer.length - 1, 0);
}

export function largestStep(buffer: StereoBuffer): number {
    let largest = 0;
    for (let i = 1; i < buffer.length; i++) largest = Math.max(largest, stepBetween(buffer, i - 1, i));
    return largest;
}
