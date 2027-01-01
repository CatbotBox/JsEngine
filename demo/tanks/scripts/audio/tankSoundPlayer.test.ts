import {describe, expect, MemoryHostCommandPlayer, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import {AUDIO_CHANNEL_NAME, AUDIO_SYSTEMS, AudioBus, AudioClip, AudioMixer, readAudioCommand} from "@jsengine/engine/audio";
import {HostCommandReader, HostCommands} from "@jsengine/engine/hostCommands";
import {TanksConfig, VariedSound} from "../../generated/resources";
import {EFFECTS_BUS, TankSoundPlayer} from "./tankSoundPlayer";

const ASKS = 3;
const VOLUME = 0.5;
const NOWHERE = 0;

interface Play {
    readonly rate: number;
    readonly gain: number;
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

function soundOf(volume: number): VariedSound {
    return Object.assign(new VariedSound(), {clips: [new AudioClip("sounds/clang.wav", new Uint8Array([1]))], volume});
}

function playsOf(player: MemoryHostCommandPlayer): Play[] {
    const reader = new HostCommandReader(), plays: Play[] = [];
    for (const batch of player.batches) {
        reader.reset(batch);
        while (reader.next()) {
            const command = reader.channel === AUDIO_CHANNEL_NAME ? readAudioCommand(reader) : undefined;
            if (command?.kind === "play") plays.push(command);
        }
    }
    return plays;
}

describe("tank sound player", () => {
    test("a bigger thing sounds lower and louder", () => {
        const [small, usual, big] = [0.75, 1, 1.25].map(sizeFraction => {
            const player = new MemoryHostCommandPlayer(), world = audioWorld(player);
            world.resources.getOrCreate(TankSoundPlayer).playAt(world, soundOf(VOLUME), NOWHERE, NOWHERE, sizeFraction);
            world.step();
            return playsOf(player)[0];
        });
        expect(small.rate > usual.rate && usual.rate > big.rate).toBe(true);
        expect(small.gain < usual.gain && usual.gain < big.gain).toBe(true);
    });

    test("a sound is heard once in a frame, however often it is asked for", () => {
        const player = new MemoryHostCommandPlayer(), world = audioWorld(player), sound = soundOf(VOLUME);
        for (let ask = 0; ask < ASKS; ask++) world.resources.getOrCreate(TankSoundPlayer).playInMenu(world, sound);
        world.step();
        expect(playsOf(player).length).toBe(1);
    });
});
