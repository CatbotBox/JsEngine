import type * as FileSystem from "fs";
import {WrapsAround} from "./dynamics";
import {resampled} from "./resampler";
import {renderSound, SoundShape} from "./sound";
import type {Sound} from "./sound";
import {songFileOf} from "./songFile";
import type {Song} from "./songMaster";
import {encodeStereoWav16, encodeWav16} from "./wavFile";

export interface DemoSounds {
    readonly directory: string;
    readonly songs: readonly Song[];
    readonly sounds: readonly Sound[];
}

const EFFECT_RATE_HZ = 32000;

export function soundFileOf(sound: Sound): Uint8Array {
    const buffer = renderSound(sound), wraps = sound.shape === SoundShape.MonoLoop ? WrapsAround.Yes : WrapsAround.No;
    const left = resampled(buffer.left, EFFECT_RATE_HZ, wraps);
    return sound.shape === SoundShape.Stereo ? encodeStereoWav16(EFFECT_RATE_HZ, left, resampled(buffer.right, EFFECT_RATE_HZ, wraps)) : encodeWav16(EFFECT_RATE_HZ, left);
}

export function writeDemoSounds(fs: typeof FileSystem, demo: DemoSounds): readonly string[] {
    fs.mkdirSync(demo.directory, {recursive: true});
    const write = (file: string, bytes: Uint8Array): string => {
        const path = `${demo.directory}/${file}`;
        fs.writeFileSync(path, bytes);
        return path;
    };
    return [...demo.sounds.map(sound => write(`${sound.file}.wav`, soundFileOf(sound))), ...demo.songs.map(song => write(`${song.file}.mp3`, songFileOf(song)))];
}
