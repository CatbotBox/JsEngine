import {AudioSource, AudioWhenNotLoaded} from "@jsengine/engine/audio";
import type {AudioClip, AudioClipPlayOptions} from "@jsengine/engine/audio";
import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {SwarmConfig} from "../../generated/config";
import type {SoundConfig} from "../../generated/config";

export const EFFECTS_BUS = "sfx";
export const EFFECT_PLAY_OPTIONS: AudioClipPlayOptions = {bus: EFFECTS_BUS, whenNotLoaded: AudioWhenNotLoaded.Skip};
const NO_TICK = -1;

export class CuesPlayedThisTick extends Resource {
    public tick = NO_TICK;
    public readonly clips = new Set<AudioClip>();
}

export function soundsOf(world: World): SoundConfig {
    return world.resources.get(SwarmConfig).sounds;
}

export function playEffect(world: World, clip: AudioClip | undefined): void {
    if (clip !== undefined) AudioSource.playClip(world, clip, EFFECT_PLAY_OPTIONS);
}

export function playCueOncePerTick(world: World, clip: AudioClip | undefined): void {
    if (clip === undefined) return;
    const played = world.resources.getOrCreate(CuesPlayedThisTick), tick = world.time.tickCount;
    if (played.tick !== tick) {
        played.tick = tick;
        played.clips.clear();
    }
    if (played.clips.has(clip)) return;
    played.clips.add(clip);
    AudioSource.playClip(world, clip, EFFECT_PLAY_OPTIONS);
}
