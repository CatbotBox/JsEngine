import {describe, expect, test} from "../testing/harness";
import {newAudioWorld, stepAudio} from "../testing/audioRig";
import type {AudioWorld} from "../testing/audioRig";
import {Vec3} from "../math/types/vec";
import {Random} from "../math/random";
import {HALF} from "../math/units";
import {AudioClip} from "./audioClip";
import {playVariedSound} from "./variedSound";
import type {VariedSound} from "./variedSound";

const PLAYS = 90;
const TAKES = 3;
const PITCH_JITTER_FRACTION = 0.04;
const VOLUME_JITTER_FRACTION = 0.1;
const UNCHANGED = 1;
const DOUBLE = 2;
const EFFECTS = "effects";

interface Play {
    readonly kind: string;
    readonly clip: number;
    readonly gain: number;
    readonly rate: number;
    readonly bus: number;
}

function soundOf(takes: number, sound: Partial<VariedSound> = {}): VariedSound {
    const clips = Array.from({length: takes}, (_, take) => new AudioClip(`sounds/take${take}.wav`, new Uint8Array([take])));
    return {clips, volume: UNCHANGED, pitchJitterFraction: 0, volumeJitterFraction: 0, ...sound};
}

function playsIn(audio: AudioWorld): Play[] {
    return (stepAudio(audio) as Play[]).filter(({kind}) => kind === "play");
}

function openAudioWorld(): AudioWorld {
    const audio = newAudioWorld(EFFECTS);
    stepAudio(audio);
    return audio;
}

describe("playVariedSound", () => {
    test("every take is heard and none twice in a row, also when two sounds alternate", () => {
        const audio = openAudioWorld(), sound = soundOf(TAKES), other = soundOf(TAKES);
        for (let play = 0; play < PLAYS; play++) {
            playVariedSound(audio.world, sound);
            playVariedSound(audio.world, other);
        }
        const plays = playsIn(audio);
        for (const clips of [plays.filter((_, index) => index % DOUBLE === 0), plays.filter((_, index) => index % DOUBLE !== 0)].map(of => of.map(({clip}) => clip))) {
            expect(clips.length).toBe(PLAYS);
            expect(new Set(clips).size).toBe(TAKES);
            expect(clips.every((clip, index) => index === 0 || clip !== clips[index - 1])).toBe(true);
        }
    });

    test("each play has its own pitch and volume within the sound's ranges, around its volume and the options'", () => {
        const audio = openAudioWorld(), sound = soundOf(1, {volume: HALF, pitchJitterFraction: PITCH_JITTER_FRACTION, volumeJitterFraction: VOLUME_JITTER_FRACTION});
        for (let play = 0; play < PLAYS; play++) playVariedSound(audio.world, sound, {volume: HALF, pitch: DOUBLE, bus: EFFECTS});
        const plays = playsIn(audio), pitches = plays.map(({rate}) => rate / DOUBLE), volumes = plays.map(({gain}) => gain / (HALF * HALF));
        for (const [values, fraction] of [[pitches, PITCH_JITTER_FRACTION], [volumes, VOLUME_JITTER_FRACTION]] as const) {
            expect(new Set(values).size).toBe(PLAYS);
            expect(Math.min(...values) >= UNCHANGED - fraction && Math.min(...values) < UNCHANGED - fraction * HALF).toBe(true);
            expect(Math.max(...values) <= UNCHANGED + fraction && Math.max(...values) > UNCHANGED + fraction * HALF).toBe(true);
        }
    });

    test("a sound with one take and no ranges plays as it is, flat or at a place", () => {
        const audio = openAudioWorld(), sound = soundOf(1);
        playVariedSound(audio.world, sound);
        playVariedSound(audio.world, sound, {position: Vec3.alloc()});
        expect(playsIn(audio).map(({gain, rate}) => [gain, rate])).toEqual([[UNCHANGED, UNCHANGED], [UNCHANGED, UNCHANGED]]);
    });

    test("the game's own Random is neither made nor drawn from, and a sound without takes is silent", () => {
        const audio = openAudioWorld();
        playVariedSound(audio.world, soundOf(TAKES));
        playVariedSound(audio.world, soundOf(0));
        expect(audio.world.resources.tryGet(Random)).toBeUndefined();
        expect(playsIn(audio).length).toBe(1);
    });
});
