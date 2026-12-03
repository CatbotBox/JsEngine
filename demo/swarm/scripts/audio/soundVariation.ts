import {AudioSource} from "@jsengine/engine/audio";
import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {Mulberry32Random} from "@jsengine/engine/math";
import type {VariedSound} from "../../generated/config";
import {EFFECT_PLAY_OPTIONS} from "./soundPlayback";

const SOUND_VARIATION_SEED = 20261204;
const UNJITTERED = 1;
const SIGNED_SPAN = 2;
const SIGNED_OFFSET = 1;
const NO_CLIPS = 0;

export class SoundVariationRandom extends Resource {
    public readonly source = new Mulberry32Random(SOUND_VARIATION_SEED);
}

function jittered(random: Mulberry32Random, fraction: number): number {
    return UNJITTERED + fraction * (random.next() * SIGNED_SPAN - SIGNED_OFFSET);
}

export function playVariedEffect(world: World, sound: VariedSound): void {
    const clips = sound.clips;
    if (clips.length === NO_CLIPS) return;
    const random = world.resources.getOrCreate(SoundVariationRandom).source;
    const clip = clips[Math.floor(random.next() * clips.length)];
    const volume = jittered(random, sound.volumeJitterFraction), pitch = jittered(random, sound.pitchJitterFraction);
    AudioSource.playClip(world, clip, {...EFFECT_PLAY_OPTIONS, volume, pitch});
}
