import {describe, expect, MemoryHostCommandPlayer, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import {AUDIO_CHANNEL_NAME, AUDIO_SYSTEMS, AudioBus, AudioClip, AudioMixer, readAudioCommand} from "@jsengine/engine/audio";
import {HostCommandReader, HostCommands} from "@jsengine/engine/hostCommands";
import {Random} from "@jsengine/engine/math";
import {VariedSound} from "../../generated/config";
import {EFFECTS_BUS} from "./soundPlayback";
import {playVariedEffect} from "./soundVariation";

const PLAYS = 90;
const PITCH_JITTER_FRACTION = 0.06;
const VOLUME_JITTER_FRACTION = 0.1;
const UNJITTERED = 1;
const VARIANT_COUNT = 3;
const NO_PLAYS = 0;
const JITTER_TOLERANCE = 1e-9;

interface PlayedVoice {
    readonly clip: number;
    readonly gain: number;
    readonly rate: number;
}

function audioWorld(player: MemoryHostCommandPlayer): World {
    const world = new World({platform: new MemoryPlatform()}), mixer = new AudioMixer();
    mixer.buses.push(Object.assign(new AudioBus(), {name: EFFECTS_BUS}));
    world.resources.insert(mixer);
    createSystems(world, AUDIO_SYSTEMS);
    world.resources.getOrCreate(HostCommands).player = player;
    world.step();
    player.clear();
    return world;
}

function playedVoices(player: MemoryHostCommandPlayer): PlayedVoice[] {
    const reader = new HostCommandReader(), voices: PlayedVoice[] = [];
    for (const batch of player.batches) {
        reader.reset(batch);
        while (reader.next()) {
            if (reader.channel !== AUDIO_CHANNEL_NAME) continue;
            const command = readAudioCommand(reader);
            if (command.kind === "play") voices.push({clip: command.clip, gain: command.gain, rate: command.rate});
        }
    }
    return voices;
}

function variedSound(): VariedSound {
    const sound = new VariedSound();
    for (let variant = 0; variant < VARIANT_COUNT; variant++) sound.clips.push(new AudioClip(`sounds/shot${variant}.wav`, new Uint8Array([variant])));
    sound.pitchJitterFraction = PITCH_JITTER_FRACTION;
    sound.volumeJitterFraction = VOLUME_JITTER_FRACTION;
    return sound;
}

describe("swarm sound variation", () => {
    test("each play picks one of the variants with its own pitch and volume inside the configured jitter", () => {
        const player = new MemoryHostCommandPlayer(), world = audioWorld(player), sound = variedSound();
        for (let play = 0; play < PLAYS; play++) playVariedEffect(world, sound);
        world.step();
        const voices = playedVoices(player);
        expect(voices.length).toBe(PLAYS);
        expect(new Set(voices.map(voice => voice.clip)).size).toBe(VARIANT_COUNT);
        expect(new Set(voices.map(voice => voice.rate)).size).toBe(PLAYS);
        expect(new Set(voices.map(voice => voice.gain)).size).toBe(PLAYS);
        for (const voice of voices) {
            expect(Math.abs(voice.rate - UNJITTERED)).toBeLessThan(PITCH_JITTER_FRACTION + JITTER_TOLERANCE);
            expect(Math.abs(voice.gain - UNJITTERED)).toBeLessThan(VOLUME_JITTER_FRACTION + JITTER_TOLERANCE);
        }
    });

    test("variation never creates or draws from the game's Random resource", () => {
        const player = new MemoryHostCommandPlayer(), world = audioWorld(player);
        playVariedEffect(world, variedSound());
        expect(world.resources.tryGet(Random)).toBeUndefined();
    });

    test("a sound without clips plays nothing", () => {
        const player = new MemoryHostCommandPlayer(), world = audioWorld(player);
        playVariedEffect(world, new VariedSound());
        world.step();
        expect(playedVoices(player).length).toBe(NO_PLAYS);
    });
});
