import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {MemoryHostCommandPlayer} from "../testing/memoryHostCommandPlayer";
import {createSystems} from "../core/createSystems";
import {World} from "../core/world";
import {HostCommandReader} from "../hostCommands/hostCommandReader";
import {HostCommands} from "../hostCommands/hostCommands";
import {AudioClip} from "./audioClip";
import {AUDIO_CHANNEL_NAME} from "./audioCommands";
import {readAudioCommand} from "./audioCommandDecoding";
import {NO_AUDIO_VOICE} from "./audioDefaults";
import {AudioBus, AudioMixer} from "./audioMixer";
import {AudioSource} from "./audioSource";
import {AUDIO_SYSTEMS} from "./audioSystems";
import {HALF} from "../math/units";

const MUSIC = 1;
const QUARTER = 0.25;
const DOUBLE_PITCH = 2;
const AUDIO_SYSTEMS_NAME = "AUDIO_SYSTEMS";

interface AudioWorld {
    readonly world: World;
    readonly player: MemoryHostCommandPlayer;
}

function audioWorldWithMusicBus(): AudioWorld {
    const world = new World({platform: new MemoryPlatform()}), player = new MemoryHostCommandPlayer(), mixer = new AudioMixer();
    mixer.buses.push(Object.assign(new AudioBus(), {name: "music"}));
    world.resources.insert(mixer);
    createSystems(world, AUDIO_SYSTEMS);
    world.resources.getOrCreate(HostCommands).player = player;
    world.step();
    player.clear();
    return {world, player};
}

function played(player: MemoryHostCommandPlayer): unknown[] {
    const reader = new HostCommandReader(), commands: unknown[] = [];
    for (const batch of player.batches) {
        reader.reset(batch);
        while (reader.next()) {
            if (reader.channel !== AUDIO_CHANNEL_NAME) continue;
            const command = readAudioCommand(reader);
            commands.push(command.kind === "loadClip" ? {kind: command.kind, clip: command.clip, bytes: [...new Uint8Array(command.bytes)]} : command);
        }
    }
    player.clear();
    return commands;
}

function step({world, player}: AudioWorld): unknown[] {
    world.step();
    return played(player);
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
            {kind: "play", voice, clip: 1, bus: MUSIC, gain: HALF, pan: 0, rate: DOUBLE_PITCH, loop: true},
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

    test("the engine keeps no state for clip voices, so commands for a voice that already ended still go to the host", () => {
        const audio = audioWorldWithMusicBus(), world = audio.world;
        const voice = AudioSource.playClip(world, jingle());
        step(audio);
        AudioSource.stopClip(world, voice);
        AudioSource.stopClip(world, voice);
        AudioSource.setClipVolume(world, voice, HALF);
        expect(step(audio)).toEqual([{kind: "stop", voice}, {kind: "stop", voice}, {kind: "setVoiceGain", voice, gain: HALF}]);
    });

    test("playClip defaults to full volume, normal pitch, once, on the master bus", () => {
        const audio = audioWorldWithMusicBus();
        AudioSource.playClip(audio.world, jingle());
        expect(step(audio)[1]).toEqual({kind: "play", voice: 1, clip: 1, bus: 0, gain: 1, pan: 0, rate: 1, loop: false});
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
