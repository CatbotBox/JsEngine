import type * as FileSystem from "fs";
import {FilterMode, filterInPlace} from "./filters";
import {loudestMoment} from "./loudness";
import {decodeAudio} from "./encodedAudio";
import {atSpeed} from "./playbackSpeed";
import {gainOfDecibels, samplesIn} from "./renderRate";
import {StereoBuffer} from "./stereoBuffer";

export interface Excerpt {
    readonly from: number;
    readonly seconds: number;
    readonly fadeSeconds: number;
    readonly speed?: number;
}

const EVEN_LUFS = -20;
const FULL = 1;
const HALF = 0.5;
const CUT_IN_SECONDS = 0.002;
const RUMBLE_HZ = 30;
const LEVEL_WINDOW_SECONDS = 0.01;

function cut(source: StereoBuffer, start: number, length: number): StereoBuffer {
    const part = new StereoBuffer(length);
    part.left.set(source.left.subarray(start, start + length));
    part.right.set(source.right.subarray(start, start + length));
    return part;
}

export function excerptOf(recording: StereoBuffer, {from, seconds, fadeSeconds, speed = FULL}: Excerpt): StereoBuffer {
    const start = samplesIn(from), part = cut(recording, start, Math.min(samplesIn(seconds), recording.length - start)), cutIn = samplesIn(CUT_IN_SECONDS), fade = samplesIn(fadeSeconds);
    for (let i = 0; i < part.length; i++) {
        const untilEnd = part.length - i, gain = Math.min(FULL, i / cutIn) * (untilEnd < fade ? HALF - HALF * Math.cos(Math.PI * untilEnd / fade) : FULL);
        part.left[i] *= gain;
        part.right[i] *= gain;
    }
    return evened(atSpeed(part, speed));
}

export function evened(sound: StereoBuffer): StereoBuffer {
    return sound.scale(gainOfDecibels(EVEN_LUFS - loudestMoment(sound)));
}

export function fromFirstLoudMoment(sound: StereoBuffer, shareOfPeak: number): StereoBuffer {
    const window = samplesIn(LEVEL_WINDOW_SECONDS), levels: number[] = [];
    for (let start = 0; start + window <= sound.length; start += window) levels.push(Math.hypot(...sound.left.subarray(start, start + window)));
    const threshold = shareOfPeak * Math.max(...levels), start = Math.max(0, levels.findIndex(level => level >= threshold) - FULL) * window;
    return cut(sound, start, sound.length - start);
}

export class Recordings {
    private readonly decoded = new Map<string, StereoBuffer>();

    public constructor(private readonly fs: typeof FileSystem, private readonly folder: string) {
    }

    public named(file: string): StereoBuffer {
        const known = this.decoded.get(file);
        if (known !== undefined) return known;
        const sound = decodeAudio(new Uint8Array(this.fs.readFileSync(`${this.folder}/${file}`)));
        for (const channel of [sound.left, sound.right]) filterInPlace(channel, FilterMode.HighPass, RUMBLE_HZ);
        this.decoded.set(file, sound);
        return sound;
    }
}
