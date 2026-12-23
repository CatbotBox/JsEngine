import {decayOf, smoothRise} from "./envelope";
import {FilterMode, FLAT_RESONANCE, StateVariableFilter} from "./filters";
import {samplesIn} from "./renderRate";
import {StereoBuffer} from "./stereoBuffer";
import {SeededNoise} from "./synthNoise";
import {SINE_WAVE, tableSample} from "./wavetable";
import type {Wavetable} from "./wavetable";

export interface SustainedTone {
    readonly hz: number;
    readonly gain: number;
    readonly wave?: Wavetable;
    readonly wobbleHz?: number;
    readonly wobbleCycles?: number;
}

export interface SteadyNoise {
    readonly mode: FilterMode;
    readonly hz: number;
    readonly gain: number;
    readonly resonance?: number;
}

export interface RepeatedKnock {
    readonly perSecond: number;
    readonly hz: number;
    readonly gain: number;
    readonly decay: number;
    readonly unevenness: number;
}

const TWO_PI = 2 * Math.PI;
const HALF = 0.5;
const FULL = 1;
const SILENCE = 0;
const PASSES_TO_SETTLE = 2;
const KNOCK_ATTACK_SECONDS = 0.001;

export class LoopCanvas {
    private readonly samples: Float32Array;
    private readonly noiseSource: SeededNoise;

    public constructor(private readonly seconds: number, seed: number) {
        this.samples = new Float32Array(samplesIn(seconds));
        this.noiseSource = new SeededNoise(seed);
    }

    public tone({hz, gain, wave = SINE_WAVE, wobbleHz = SILENCE, wobbleCycles = SILENCE}: SustainedTone): this {
        const table = wave.tableFor(hz), start = HALF * (this.noiseSource.next() + FULL);
        this.add(progress => {
            const cycles = start + this.wholeCycles(hz) * progress + wobbleCycles * Math.sin(TWO_PI * this.wholeCycles(wobbleHz) * progress);
            return gain * tableSample(table, cycles - Math.floor(cycles));
        });
        return this;
    }

    public noise({mode, hz, gain, resonance = FLAT_RESONANCE}: SteadyNoise): this {
        const noise = Float32Array.from(this.samples, () => this.noiseSource.next()), filtered = this.settled(noise, mode, hz, resonance);
        for (let i = 0; i < filtered.length; i++) this.samples[i] += gain * filtered[i];
        return this;
    }

    public knocks({perSecond, hz, gain, decay, unevenness}: RepeatedKnock): this {
        const count = this.wholeCycles(perSecond), levels = Array.from({length: count}, () => FULL + unevenness * this.noiseSource.next());
        const pitches = levels.map(() => FULL + unevenness * HALF * this.noiseSource.next());
        this.add(progress => {
            const knock = Math.floor(progress * count), at = (progress - knock / count) * this.seconds, fadeOut = Math.min(FULL, count * (FULL - (progress * count - knock)));
            return gain * levels[knock] * fadeOut * smoothRise(at, KNOCK_ATTACK_SECONDS) * decayOf(at, decay) * Math.sin(TWO_PI * hz * pitches[knock] * at);
        });
        return this;
    }

    public throb(perSecond: number, depth: number): this {
        const cycles = this.wholeCycles(perSecond);
        for (let i = 0; i < this.samples.length; i++) this.samples[i] *= FULL - depth * (HALF + HALF * Math.sin(TWO_PI * cycles * i / this.samples.length));
        return this;
    }

    public drive(amount: number): this {
        for (let i = 0; i < this.samples.length; i++) this.samples[i] = Math.tanh(amount * this.samples[i]) / amount;
        return this;
    }

    public cut(mode: FilterMode, hz: number): this {
        this.samples.set(this.settled(this.samples, mode, hz, FLAT_RESONANCE));
        return this;
    }

    public finished(): StereoBuffer {
        return StereoBuffer.duplicating(this.samples);
    }

    private add(sampleAt: (progress: number) => number): void {
        for (let i = 0; i < this.samples.length; i++) this.samples[i] += sampleAt(i / this.samples.length);
    }

    private wholeCycles(hz: number): number {
        return Math.round(hz * this.seconds);
    }

    private settled(source: Float32Array, mode: FilterMode, hz: number, resonance: number): Float32Array {
        const filter = new StateVariableFilter(mode, hz, resonance), result = new Float32Array(source.length);
        for (let pass = 0; pass < PASSES_TO_SETTLE; pass++) for (let i = 0; i < source.length; i++) result[i] = filter.filter(source[i]);
        return result;
    }
}
