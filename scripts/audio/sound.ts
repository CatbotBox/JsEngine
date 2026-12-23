import {limitPeaks, WrapsAround} from "./dynamics";
import {FilterMode, filterInPlace} from "./filters";
import {loudestMoment} from "./loudness";
import {gainOfDecibels} from "./renderRate";
import {StereoBuffer} from "./stereoBuffer";

export const SoundShape = {
    Mono: "mono",
    Stereo: "stereo",
    MonoLoop: "monoLoop",
} as const;

export type SoundShape = typeof SoundShape[keyof typeof SoundShape];

export interface Drawing {
    finished(): StereoBuffer;
}

export interface Sound {
    readonly file: string;
    readonly shape: SoundShape;
    readonly loudness: number;
    readonly draw: () => Drawing;
}

const CEILING_DECIBELS = -1.5;
const LOWEST_USEFUL_HZ = 25;
const TAIL_FLOOR_DECIBELS = -48;
const TAIL_FADE_FRACTION = 0.2;
const MONO_PLAYBACK_DECIBELS = -3.01;
const NO_CHANGE = 0;
const HALF = 0.5;
const FULL = 1;

function withoutSilentTail(buffer: StereoBuffer): StereoBuffer {
    const floor = buffer.peak() * gainOfDecibels(TAIL_FLOOR_DECIBELS);
    let end = buffer.length;
    while (end > 0 && Math.max(Math.abs(buffer.left[end - 1]), Math.abs(buffer.right[end - 1])) < floor) end--;
    const trimmed = new StereoBuffer(end), fade = Math.round(end * TAIL_FADE_FRACTION);
    trimmed.left.set(buffer.left.subarray(0, end));
    trimmed.right.set(buffer.right.subarray(0, end));
    for (let i = 0; i < fade; i++) {
        const gain = HALF - HALF * Math.cos(Math.PI * i / fade), at = end - FULL - i;
        trimmed.left[at] *= gain;
        trimmed.right[at] *= gain;
    }
    return trimmed;
}

export function renderSound(sound: Sound): StereoBuffer {
    const loops = sound.shape === SoundShape.MonoLoop, drawn = sound.draw().finished();
    const shaped = sound.shape === SoundShape.Stereo ? drawn : StereoBuffer.duplicating(drawn.toMono());
    if (!loops) for (const channel of [shaped.left, shaped.right]) filterInPlace(channel, FilterMode.HighPass, LOWEST_USEFUL_HZ);
    const ready = loops ? shaped : withoutSilentTail(shaped);
    const playbackLoss = sound.shape === SoundShape.Stereo ? NO_CHANGE : MONO_PLAYBACK_DECIBELS;
    ready.scale(gainOfDecibels(sound.loudness - playbackLoss - loudestMoment(ready)));
    limitPeaks(ready, gainOfDecibels(CEILING_DECIBELS), loops ? WrapsAround.Yes : WrapsAround.No);
    return ready;
}
