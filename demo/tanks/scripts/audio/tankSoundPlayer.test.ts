import {describe, expect, MemoryHostCommandPlayer, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import {AUDIO_CHANNEL_NAME, AUDIO_SYSTEMS, AudioBus, AudioClip, AudioMixer, readAudioCommand} from "@jsengine/engine/audio";
import {HostCommandReader, HostCommands} from "@jsengine/engine/hostCommands";
import {Random} from "@jsengine/engine/math";
import {TanksConfig, TankSound, VariedTankSound} from "../../generated/config";
import {EFFECTS_BUS, TankSoundPlayer} from "./tankSoundPlayer";

const PLAYS = 60;
const TAKES = 3;
const NOWHERE = 0;

function clip(take: number): AudioClip {
    return new AudioClip(`sounds/take${take}.wav`, new Uint8Array([take]));
}

function audioWorld(player: MemoryHostCommandPlayer): World {
    const world = new World({platform: new MemoryPlatform()}), mixer = new AudioMixer();
    mixer.buses.push(Object.assign(new AudioBus(), {name: EFFECTS_BUS}));
    world.resources.insert(mixer);
    world.resources.insert(new TanksConfig());
    createSystems(world, AUDIO_SYSTEMS);
    world.resources.getOrCreate(HostCommands).player = player;
    return world;
}

function clipsPlayed(sound: TankSound, inspect: (world: World) => void = () => {}): number[] {
    const player = new MemoryHostCommandPlayer(), world = audioWorld(player), sounds = world.resources.getOrCreate(TankSoundPlayer);
    for (let play = 0; play < PLAYS; play++) {
        sounds.playInMenu(world, sound);
        world.step();
    }
    inspect(world);
    const reader = new HostCommandReader(), clips: number[] = [];
    for (const batch of player.batches) {
        reader.reset(batch);
        while (reader.next()) {
            if (reader.channel !== AUDIO_CHANNEL_NAME) continue;
            const command = readAudioCommand(reader);
            if (command.kind === "play") clips.push(command.clip);
        }
    }
    return clips;
}

function firstPlayOf(player: MemoryHostCommandPlayer): {readonly rate: number; readonly gain: number} {
    const reader = new HostCommandReader();
    for (const batch of player.batches) {
        reader.reset(batch);
        while (reader.next()) {
            const command = reader.channel === AUDIO_CHANNEL_NAME ? readAudioCommand(reader) : undefined;
            if (command?.kind === "play") return command;
        }
    }
    throw new Error("nothing was played");
}

describe("tank sound player", () => {
    test("a varied sound uses every take and never the same one twice in a row", () => {
        const sound = Object.assign(new VariedTankSound(), {clip: clip(0), variations: [clip(1), clip(2)], volume: 1});
        const clips = clipsPlayed(sound, world => expect(world.resources.tryGet(Random)).toBeUndefined());
        expect(new Set(clips).size).toBe(TAKES);
        expect(clips.length).toBeGreaterThan(TAKES);
        expect(clips.every((played, index) => index === 0 || played !== clips[index - 1])).toBe(true);
    });

    test("a bigger thing sounds lower and louder", () => {
        const [small, usual, big] = [0.75, 1, 1.25].map(sizeFraction => {
            const player = new MemoryHostCommandPlayer(), world = audioWorld(player);
            world.resources.getOrCreate(TankSoundPlayer).playAt(world, Object.assign(new TankSound(), {clip: clip(0), volume: 0.5}), NOWHERE, NOWHERE, sizeFraction);
            world.step();
            return firstPlayOf(player);
        });
        expect(small.rate > usual.rate && usual.rate > big.rate).toBe(true);
        expect(small.gain < usual.gain && usual.gain < big.gain).toBe(true);
    });

    test("a plain sound always plays its one clip", () => {
        expect(new Set(clipsPlayed(Object.assign(new TankSound(), {clip: clip(0), volume: 1}))).size).toBe(1);
    });
});
