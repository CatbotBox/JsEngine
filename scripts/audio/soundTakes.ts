import type {StereoBuffer} from "./stereoBuffer";
import type {SeededNoise} from "./synthNoise";

const TAKES_PER_SOUND = 3;

export class SoundTakes {
    private readonly takes = new Map<string, StereoBuffer[]>();
    private readonly played = new Map<string, number>();

    public constructor(private readonly noise: SeededNoise) {
    }

    public next(key: string, record: (noise: SeededNoise) => StereoBuffer): StereoBuffer {
        const takes = this.takes.get(key) ?? [], count = this.played.get(key) ?? 0, index = count % TAKES_PER_SOUND;
        this.played.set(key, count + 1);
        if (index < takes.length) return takes[index];
        const take = record(this.noise);
        this.takes.set(key, [...takes, take]);
        return take;
    }
}
