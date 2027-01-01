import {AudioWhenNotLoaded, playVariedSound} from "@jsengine/engine/audio";
import type {AudioOneShotOptions, VariedSound} from "@jsengine/engine/audio";
import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {SwarmConfig} from "../../generated/resources";
import type {SoundConfig} from "../../generated/resources";

export const EFFECTS_BUS = "sfx";
export const EFFECT_PLAY_OPTIONS: AudioOneShotOptions = {bus: EFFECTS_BUS, whenNotLoaded: AudioWhenNotLoaded.Skip};
const NO_TICK = -1;

export class CuesPlayedThisTick extends Resource {
    public tick = NO_TICK;
    public readonly sounds = new Set<VariedSound>();
}

export function soundsOf(world: World): SoundConfig {
    return world.resources.get(SwarmConfig).sounds;
}

export function playEffect(world: World, sound: VariedSound): void {
    playVariedSound(world, sound, EFFECT_PLAY_OPTIONS);
}

export function playCueOncePerTick(world: World, sound: VariedSound): void {
    const played = world.resources.getOrCreate(CuesPlayedThisTick), tick = world.time.tickCount;
    if (played.tick !== tick) {
        played.tick = tick;
        played.sounds.clear();
    }
    if (played.sounds.has(sound)) return;
    played.sounds.add(sound);
    playEffect(world, sound);
}
