import {AudioMixer} from "@jsengine/engine/audio";
import type {AudioBus} from "@jsengine/engine/audio";
import {MUSIC_BUS_NAME} from "@jsengine/engine/audio/music";
import type {World} from "@jsengine/engine/core";
import {SaveData} from "@jsengine/engine/saveData";
import {VOLUMES_DOCUMENT} from "./shopSave";
import {EFFECTS_BUS} from "./shopSounds";

function busNamed(world: World, busName: string): AudioBus | undefined {
    return world.resources.tryGet(AudioMixer)?.buses.find(bus => bus.name === busName);
}

function setBusVolumeIfPresent(world: World, busName: string, volume: number): void {
    const bus = busNamed(world, busName);
    if (bus !== undefined && bus.volume !== volume) bus.volume = volume;
}

export function applySavedVolumes(world: World): void {
    const saved = world.resources.getOrCreate(SaveData).load(VOLUMES_DOCUMENT);
    if (saved === undefined) return;
    setBusVolumeIfPresent(world, MUSIC_BUS_NAME, saved.musicVolume);
    setBusVolumeIfPresent(world, EFFECTS_BUS, saved.soundVolume);
}
