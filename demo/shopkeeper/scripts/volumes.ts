import {AudioMixer} from "@jsengine/engine/audio";
import type {AudioBus} from "@jsengine/engine/audio";
import {MUSIC_BUS_NAME} from "@jsengine/engine/audio/music";
import type {World} from "@jsengine/engine/core";
import {SaveData} from "@jsengine/engine/saveData";
import {ShopVolume} from "./components";
import {VOLUMES_DOCUMENT} from "./shopSave";
import {EFFECTS_BUS} from "./shopSounds";

const FULL_VOLUME = 1;

function busOf(volume: ShopVolume): string {
    return volume === ShopVolume.Music ? MUSIC_BUS_NAME : EFFECTS_BUS;
}

function busFor(world: World, volume: ShopVolume): AudioBus | undefined {
    const busName = busOf(volume);
    return world.resources.tryGet(AudioMixer)?.buses.find(bus => bus.name === busName);
}

function applyVolume(world: World, volume: ShopVolume, value: number): void {
    const bus = busFor(world, volume);
    if (bus !== undefined && bus.volume !== value) bus.volume = value;
}

export function volumeOf(world: World, volume: ShopVolume): number {
    return busFor(world, volume)?.volume ?? FULL_VOLUME;
}

export function applySavedVolumes(world: World): void {
    const saved = world.resources.getOrCreate(SaveData).load(VOLUMES_DOCUMENT);
    if (saved === undefined) return;
    applyVolume(world, ShopVolume.Music, saved.musicVolume);
    applyVolume(world, ShopVolume.Sound, saved.soundVolume);
}

export function setVolume(world: World, volume: ShopVolume, value: number): void {
    if (volumeOf(world, volume) === value) return;
    applyVolume(world, volume, value);
    world.resources.getOrCreate(SaveData).save(VOLUMES_DOCUMENT, {musicVolume: volumeOf(world, ShopVolume.Music), soundVolume: volumeOf(world, ShopVolume.Sound)});
}
