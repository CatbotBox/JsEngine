import {describe, expect, test} from "../testing/harness";
import {newAudioWorld, playCommand, stepAudio as step} from "../testing/audioRig";
import type {AudioWorld} from "../testing/audioRig";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core/world";
import {AudioClip} from "./audioClip";
import {NO_AUDIO_VOICE} from "./audioDefaults";
import {AudioSource} from "./audioSource";
import {HALF} from "../math/units";

const MUSIC = 1;
const QUARTER = 0.25;
const DOUBLE_PITCH = 2;
const AUDIO_SYSTEMS_NAME = "AUDIO_SYSTEMS";

function audioWorldWithMusicBus(): AudioWorld {
    const audio = newAudioWorld("music");
    step(audio);
    return audio;
}

function jingle(): AudioClip {
    return new AudioClip("sounds/jingle.wav", new Uint8Array([4, 2]));
}

describe("AudioSource clip primitives", () => {
    test("playClip plays flat on the voice's bus and returns its voice; volume, pitch and stop record their own commands", () => {
        const audio = audioWorldWithMusicBus(), world = audio.world;
        const voice = AudioSource.playClip(world, jingle(), {volume: HALF, pitch: DOUBLE_PITCH, loop: true, bus: "music"});
        expect(voice).toBe(1);
        expect(step(audio)).toEqual([
            {kind: "loadClip", clip: 1, bytes: [4, 2]},
            playCommand(voice, 1, {bus: MUSIC, gain: HALF, rate: DOUBLE_PITCH, loop: true}),
        ]);
        AudioSource.setClipVolume(world, voice, QUARTER);
        AudioSource.setClipPitch(world, voice, HALF);
        AudioSource.stopClip(world, voice);
        expect(step(audio)).toEqual([
            {kind: "setVoiceGain", voice, gain: QUARTER},
            {kind: "setVoiceRate", voice, rate: HALF},
            {kind: "stop", voice},
        ]);
    });

    test("playClip defaults to full volume, normal pitch, once, on the master bus; commands for a voice that already ended still go to the host", () => {
        const audio = audioWorldWithMusicBus(), world = audio.world;
        const voice = AudioSource.playClip(world, jingle());
        expect(step(audio)[1]).toEqual(playCommand(voice, 1));
        AudioSource.stopClip(world, voice);
        AudioSource.stopClip(world, voice);
        AudioSource.setClipVolume(world, voice, HALF);
        expect(step(audio)).toEqual([{kind: "stop", voice}, {kind: "stop", voice}, {kind: "setVoiceGain", voice, gain: HALF}]);
    });

    test("NO_AUDIO_VOICE records nothing", () => {
        const audio = audioWorldWithMusicBus();
        AudioSource.setClipVolume(audio.world, NO_AUDIO_VOICE, HALF);
        AudioSource.setClipPitch(audio.world, NO_AUDIO_VOICE, HALF);
        AudioSource.stopClip(audio.world, NO_AUDIO_VOICE);
        expect(step(audio)).toEqual([]);
    });

    test("an unknown bus throws naming it", () => {
        const audio = audioWorldWithMusicBus();
        expect(() => AudioSource.playClip(audio.world, jingle(), {bus: "sfx"})).toThrow(`"sfx"`);
    });

    test("each primitive throws naming AUDIO_SYSTEMS without the audio systems", () => {
        const world = new World({platform: new MemoryPlatform()});
        expect(() => AudioSource.playClip(world, jingle())).toThrow(AUDIO_SYSTEMS_NAME);
        expect(() => AudioSource.setClipVolume(world, 1, HALF)).toThrow(AUDIO_SYSTEMS_NAME);
        expect(() => AudioSource.setClipPitch(world, 1, HALF)).toThrow(AUDIO_SYSTEMS_NAME);
        expect(() => AudioSource.stopClip(world, 1)).toThrow(AUDIO_SYSTEMS_NAME);
    });
});
