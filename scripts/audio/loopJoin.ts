import type {StereoBuffer} from "./stereoBuffer";

export function loopJoinStep(buffer: StereoBuffer): number {
    const last = buffer.length - 1;
    return Math.max(Math.abs(buffer.left[0] - buffer.left[last]), Math.abs(buffer.right[0] - buffer.right[last]));
}

export function largestStep(buffer: StereoBuffer): number {
    let largest = 0;
    for (let i = 1; i < buffer.length; i++) largest = Math.max(largest, Math.abs(buffer.left[i] - buffer.left[i - 1]), Math.abs(buffer.right[i] - buffer.right[i - 1]));
    return largest;
}
