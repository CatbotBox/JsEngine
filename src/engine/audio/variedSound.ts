import {Resource} from "../core/resource";
import type {World} from "../core/world";
import {Random} from "../math/random";
import type {AudioClip} from "./audioClip";
import {playOneShot} from "./audioOneShot";
import type {AudioOneShotOptions} from "./audioOneShot";

export interface VariedSound {
    readonly clips: readonly AudioClip[];
    readonly volume: number;
    readonly pitchJitterFraction: number;
    readonly volumeJitterFraction: number;
}

const VARIATION_SEED = 20261223;
const NO_CLIPS = 0;
const ONE_CLIP = 1;
const ONLY_CLIP = 0;
const NEXT_CLIP = 1;
const UNCHANGED = 1;

class SoundVariation extends Resource {
    private readonly random = new Random(VARIATION_SEED);
    private readonly lastTakes = new WeakMap<VariedSound, number>();

    public nextClip(sound: VariedSound): AudioClip {
        const clips = sound.clips, count = clips.length;
        if (count === ONE_CLIP) return clips[ONLY_CLIP];
        const last = this.lastTakes.get(sound);
        const take = last === undefined ? this.random.indexBelow(count) : (last + NEXT_CLIP + this.random.indexBelow(count - ONE_CLIP)) % count;
        this.lastTakes.set(sound, take);
        return clips[take];
    }

    public scaleWithin(jitterFraction: number): number {
        return this.random.between(UNCHANGED - jitterFraction, UNCHANGED + jitterFraction);
    }
}

export function playVariedSound(world: World, sound: VariedSound, options?: AudioOneShotOptions): void {
    if (sound.clips.length === NO_CLIPS) return;
    const variation = world.resources.getOrCreate(SoundVariation);
    playOneShot(world, variation.nextClip(sound), sound.volume * variation.scaleWithin(sound.volumeJitterFraction), variation.scaleWithin(sound.pitchJitterFraction), options);
}
