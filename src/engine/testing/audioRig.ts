import {AudioBus, AudioMixer} from "../audio/audioMixer";
import {AUDIO_SYSTEMS} from "../audio/audioSystems";
import {createSystems} from "../core/createSystems";
import {World} from "../core/world";
import {HostCommands} from "../hostCommands/hostCommands";
import {MemoryHostCommandPlayer} from "./memoryHostCommandPlayer";
import {MemoryPlatform} from "./memoryPlatform";
import {takePlayedAudioCommands} from "./playedAudioCommands";

export const MASTER_BUS = 0;
export const MASTER_GAIN = {kind: "setBusGain", bus: MASTER_BUS, gain: 1};

export interface AudioWorld {
    readonly world: World;
    readonly player: MemoryHostCommandPlayer;
}

export function installAudio(world: World): AudioWorld {
    const player = new MemoryHostCommandPlayer();
    createSystems(world, AUDIO_SYSTEMS);
    world.resources.getOrCreate(HostCommands).player = player;
    return {world, player};
}

export function newAudioWorld(...busNames: string[]): AudioWorld {
    const world = new World({platform: new MemoryPlatform()});
    if (busNames.length > 0) {
        const mixer = new AudioMixer();
        mixer.buses.push(...busNames.map(name => Object.assign(new AudioBus(), {name})));
        world.resources.insert(mixer);
    }
    return installAudio(world);
}

export function stepAudio({world, player}: AudioWorld): unknown[] {
    world.step();
    return takePlayedAudioCommands(player);
}

export function playCommand(voice: number, clip: number, overrides: object = {}): object {
    return {kind: "play", voice, clip, bus: MASTER_BUS, gain: 1, pan: 0, rate: 1, loop: false, ...overrides};
}
