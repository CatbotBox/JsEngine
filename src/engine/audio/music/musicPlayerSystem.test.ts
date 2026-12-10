import {describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {MemoryHostCommandPlayer} from "../../testing/memoryHostCommandPlayer";
import {createSystems} from "../../core/createSystems";
import {NetworkRoles} from "../../core/networkRoles";
import {PlaySessions} from "../../core/playSessions";
import {World} from "../../core/world";
import {HostCommandReader} from "../../hostCommands/hostCommandReader";
import {HostCommands} from "../../hostCommands/hostCommands";
import {HALF} from "../../math/units";
import {AudioClip} from "../audioClip";
import {AUDIO_CHANNEL_NAME} from "../audioCommands";
import {readAudioCommand} from "../audioCommandDecoding";
import type {AudioCommand} from "../audioCommandDecoding";
import {AudioBus, AudioMixer} from "../audioMixer";
import {MUSIC_BUS_NAME, MusicPlayer} from "./musicPlayer";
import {MusicPlayerSystem} from "./musicPlayerSystem";
import {MUSIC_PLAYER_SYSTEMS} from "./musicPlayerSystems";

const MUSIC_BUS = 1;
const FADE_MS = 100;
const LONG_FADE_MS = 200;
const HALF_FADE_MS = FADE_MS * HALF;
const QUARTER = 0.25;
const THREE_QUARTERS = 0.75;
const DUCKED_HALFWAY = 0.625;
const SILENT = 0;
const FULL = 1;
const FIRST_VOICE = 1;
const SECOND_VOICE = 2;
const TITLE_CLIP = 1;
const BATTLE_CLIP = 2;
const WITH_HOST_PLAYER = true;
const WITHOUT_HOST_PLAYER = false;

interface MusicWorld {
    readonly world: World;
    readonly player: MemoryHostCommandPlayer;
    readonly music: MusicPlayer;
}

function musicWorld(attachHostPlayer: boolean): MusicWorld {
    const world = new World({platform: new MemoryPlatform()}), player = new MemoryHostCommandPlayer(), mixer = new AudioMixer();
    mixer.buses.push(Object.assign(new AudioBus(), {name: MUSIC_BUS_NAME}));
    world.resources.insert(mixer);
    const music = Object.assign(new MusicPlayer(), {fadeInMs: FADE_MS, fadeOutMs: FADE_MS, duckFadeMs: FADE_MS});
    world.resources.insert(music);
    createSystems(world, MUSIC_PLAYER_SYSTEMS);
    if (attachHostPlayer) world.resources.getOrCreate(HostCommands).player = player;
    world.step(HALF_FADE_MS);
    player.clear();
    return {world, player, music};
}

function step({world, player}: MusicWorld, deltaMs: number = HALF_FADE_MS): AudioCommand[] {
    world.step(deltaMs);
    const reader = new HostCommandReader(), commands: AudioCommand[] = [];
    for (const batch of player.batches) {
        reader.reset(batch);
        while (reader.next()) {
            if (reader.channel !== AUDIO_CHANNEL_NAME) continue;
            const command = readAudioCommand(reader);
            if (command.kind !== "loadClip") commands.push(command);
        }
    }
    player.clear();
    return commands;
}

function clipNamed(name: string): AudioClip {
    return new AudioClip(`music/${name}.ogg`, new Uint8Array([FULL]));
}

function play(voice: number, clip: number): AudioCommand {
    return {kind: "play", voice, clip, bus: MUSIC_BUS, gain: SILENT, pan: SILENT, rate: FULL, loop: true};
}

function gain(voice: number, value: number): AudioCommand {
    return {kind: "setVoiceGain", voice, gain: value};
}

function firstVoiceGains(commands: readonly AudioCommand[]): AudioCommand[] {
    return commands.filter(command => command.kind === "setVoiceGain" && command.voice === FIRST_VOICE);
}

function playingTitle(): MusicWorld {
    const audio = musicWorld(WITH_HOST_PLAYER);
    audio.music.track = clipNamed("title");
    step(audio, FADE_MS);
    return audio;
}

describe("MusicPlayerSystem", () => {
    test("a wanted track plays looping on the music bus and fades in, then sends nothing while it holds", () => {
        const audio = musicWorld(WITH_HOST_PLAYER);
        audio.music.track = clipNamed("title");
        expect(step(audio)).toEqual([play(FIRST_VOICE, TITLE_CLIP), gain(FIRST_VOICE, HALF)]);
        expect(step(audio)).toEqual([gain(FIRST_VOICE, FULL)]);
        expect(step(audio)).toEqual([]);
    });

    test("switching tracks crossfades: the new track fades in while the old one fades out and is stopped", () => {
        const audio = playingTitle();
        audio.music.fadeOutMs = LONG_FADE_MS;
        audio.music.track = clipNamed("battle");
        expect(step(audio)).toEqual([play(SECOND_VOICE, BATTLE_CLIP), gain(SECOND_VOICE, HALF), gain(FIRST_VOICE, THREE_QUARTERS)]);
        expect(step(audio)).toEqual([gain(SECOND_VOICE, FULL), gain(FIRST_VOICE, HALF)]);
        expect(step(audio, FADE_MS)).toEqual([{kind: "stop", voice: FIRST_VOICE}]);
        expect(step(audio)).toEqual([]);
    });

    test("an undefined track fades to silence and stops the voice", () => {
        const audio = playingTitle();
        audio.music.track = undefined;
        expect(step(audio)).toEqual([gain(FIRST_VOICE, HALF)]);
        expect(step(audio)).toEqual([{kind: "stop", voice: FIRST_VOICE}]);
        expect(step(audio)).toEqual([]);
    });

    test("a lower duck volume fades the music down and restoring it fades back up", () => {
        const audio = playingTitle();
        audio.music.duckVolume = QUARTER;
        expect(step(audio)).toEqual([gain(FIRST_VOICE, DUCKED_HALFWAY)]);
        expect(step(audio)).toEqual([gain(FIRST_VOICE, QUARTER)]);
        audio.music.duckVolume = FULL;
        expect(step(audio)).toEqual([gain(FIRST_VOICE, DUCKED_HALFWAY)]);
        expect(step(audio)).toEqual([gain(FIRST_VOICE, FULL)]);
    });

    test("a track fading out keeps the duck it had when its fade began while the new track follows the live duck", () => {
        const audio = playingTitle();
        audio.music.duckVolume = QUARTER;
        step(audio, FADE_MS);
        audio.music.track = clipNamed("battle");
        audio.music.duckVolume = FULL;
        expect(step(audio)).toEqual([play(SECOND_VOICE, BATTLE_CLIP), gain(SECOND_VOICE, DUCKED_HALFWAY * HALF), gain(FIRST_VOICE, QUARTER * HALF)]);
        expect(step(audio)).toEqual([gain(SECOND_VOICE, FULL), {kind: "stop", voice: FIRST_VOICE}]);
    });

    test("a track wanted again while fading out follows the live duck again", () => {
        const audio = playingTitle(), title = audio.music.track;
        audio.music.duckVolume = QUARTER;
        step(audio, FADE_MS);
        audio.music.track = clipNamed("battle");
        audio.music.duckVolume = FULL;
        expect(firstVoiceGains(step(audio))).toEqual([gain(FIRST_VOICE, QUARTER * HALF)]);
        audio.music.track = title;
        expect(firstVoiceGains(step(audio))).toEqual([gain(FIRST_VOICE, FULL)]);
    });

    test("the track volume scales the playing track", () => {
        const audio = playingTitle();
        audio.music.volume = HALF;
        expect(step(audio)).toEqual([gain(FIRST_VOICE, HALF)]);
    });

    test("an ended play session forgets the old voice and starts the track again on a new one", () => {
        const audio = playingTitle();
        audio.world.resources.getOrCreate(PlaySessions).end();
        expect(step(audio)).toEqual([{kind: "stopAll"}, {kind: "resume"}]);
        expect(step(audio)).toEqual([play(SECOND_VOICE, TITLE_CLIP), gain(SECOND_VOICE, HALF)]);
    });

    test("without a host command player nothing plays, and the track starts fresh once a player arrives", () => {
        const audio = musicWorld(WITHOUT_HOST_PLAYER);
        audio.music.track = clipNamed("title");
        expect(step(audio, FADE_MS)).toEqual([]);
        audio.world.resources.getOrCreate(HostCommands).player = audio.player;
        expect(step(audio)).toEqual([play(FIRST_VOICE, TITLE_CLIP), gain(FIRST_VOICE, HALF)]);
    });

    test("a server world never creates the music player system", () => {
        const world = new World({platform: new MemoryPlatform()});
        createSystems(world, MUSIC_PLAYER_SYSTEMS, NetworkRoles.Server);
        expect(world.hasSystem(MusicPlayerSystem)).toBe(false);
    });
});
