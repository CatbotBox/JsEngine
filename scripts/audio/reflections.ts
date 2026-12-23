import {FilterMode, filterInPlace} from "./filters";
import {samplesIn} from "./renderRate";
import {mixCut, mixWrapped, StereoBuffer} from "./stereoBuffer";

export interface Reflection {
    readonly seconds: number;
    readonly gain: number;
    readonly dampingHz: number;
    readonly pan: number;
}

function copyOf(source: StereoBuffer): StereoBuffer {
    const copy = new StereoBuffer(source.length);
    copy.left.set(source.left);
    copy.right.set(source.right);
    return copy;
}

function dampedCopy(source: StereoBuffer, dampingHz: number): StereoBuffer {
    const copy = copyOf(source);
    filterInPlace(copy.left, FilterMode.LowPass, dampingHz);
    filterInPlace(copy.right, FilterMode.LowPass, dampingHz);
    return copy;
}

export function loopedReflections(send: StereoBuffer, reflections: readonly Reflection[]): StereoBuffer {
    const wet = new StereoBuffer(send.length);
    for (const {seconds, gain, dampingHz, pan} of reflections) mixWrapped(wet, dampedCopy(send, dampingHz), samplesIn(seconds), gain, pan);
    return wet;
}

export function withReflections(dry: StereoBuffer, reflections: readonly Reflection[]): StereoBuffer {
    const mixed = copyOf(dry);
    for (const {seconds, gain, dampingHz, pan} of reflections) mixCut(mixed, dampedCopy(dry, dampingHz), samplesIn(seconds), gain, pan);
    return mixed;
}
