import {decayOf, smoothRise} from "./envelope";
import {FilterMode, filterInPlace, FLAT_RESONANCE, StateVariableFilter} from "./filters";
import {hzOf, midiOf} from "./musicNotation";
import {RENDER_RATE_HZ, samplesIn} from "./renderRate";
import {reverbTail} from "./reverb";
import type {RoomSettings} from "./reverb";
import {CENTRE_PAN, mixCut, StereoBuffer} from "./stereoBuffer";
import {SeededNoise} from "./synthNoise";
import type {Voice} from "./voices/voice";
import {SINE_WAVE, tableSample} from "./wavetable";
import type {Wavetable} from "./wavetable";

export interface LayerTiming {
    readonly gain: number;
    readonly attack?: number;
    readonly decay: number;
    readonly hold?: number;
    readonly start?: number;
    readonly pan?: number;
}

export interface ToneLayer extends LayerTiming {
    readonly from: number;
    readonly to: number;
    readonly bend: number;
    readonly wave?: Wavetable;
    readonly growlHz?: number;
    readonly growlDepth?: number;
}

export interface NoiseLayer extends LayerTiming {
    readonly from: number;
    readonly to: number;
    readonly bend: number;
    readonly mode?: FilterMode;
    readonly resonance?: number;
    readonly width?: number;
}

export interface PlayedNote {
    readonly gain: number;
    readonly start?: number;
    readonly hold: number;
    readonly pan?: number;
    readonly velocity?: number;
}

export interface Placement {
    readonly gain: number;
    readonly start?: number;
    readonly pan?: number;
}

export interface DebrisLayer {
    readonly count: number;
    readonly start: number;
    readonly span: number;
    readonly lowestHz: number;
    readonly highestHz: number;
    readonly gain: number;
    readonly decay: number;
    readonly resonance: number;
}

const DEFAULT_ATTACK_SECONDS = 0.001;
const INAUDIBLE_DECAYS = 7;
const CONTROL_SAMPLES = 16;
const FULL = 1;
const HALF = 0.5;
const SILENCE = 0;
const TWO_PI = 2 * Math.PI;
const DEBRIS_CROWDING = 1.8;
const DEBRIS_FADE = 0.75;
const FULL_VELOCITY = 1;

export class SoundCanvas {
    private readonly noiseSource: SeededNoise;
    private buffer: StereoBuffer;

    public constructor(private readonly seconds: number, seed: number) {
        this.noiseSource = new SeededNoise(seed);
        this.buffer = new StereoBuffer(samplesIn(seconds));
    }

    public tone(layer: ToneLayer): this {
        const samples = this.layerSamples(layer), growlHz = layer.growlHz ?? SILENCE, growlDepth = layer.growlDepth ?? SILENCE;
        const wave = layer.wave ?? SINE_WAVE, table = wave.tableFor(Math.max(layer.from, layer.to) * (FULL + growlDepth));
        let phase = SILENCE;
        for (let i = 0; i < samples.length; i++) {
            const at = i / RENDER_RATE_HZ, hz = this.bentHz(layer, at) * (FULL + growlDepth * Math.sin(TWO_PI * growlHz * at));
            samples[i] = tableSample(table, phase) * this.level(layer, at);
            phase = (phase + hz / RENDER_RATE_HZ) % FULL;
        }
        return this.paste(StereoBuffer.duplicating(samples), layer);
    }

    public noise(layer: NoiseLayer): this {
        const source = this.layerSamples(layer), result = new StereoBuffer(source.length), width = layer.width ?? SILENCE;
        const mode = layer.mode ?? FilterMode.LowPass, resonance = layer.resonance ?? FLAT_RESONANCE;
        const left = new StateVariableFilter(mode, layer.from, resonance), right = new StateVariableFilter(mode, layer.from, resonance);
        for (let i = 0; i < source.length; i++) {
            const at = i / RENDER_RATE_HZ;
            if (i % CONTROL_SAMPLES === 0) {
                left.tune(this.bentHz(layer, at), resonance);
                right.tune(this.bentHz(layer, at), resonance);
            }
            const shared = (FULL - width) * this.noiseSource.next(), level = this.level(layer, at);
            result.left[i] = level * left.filter(shared + width * this.noiseSource.next());
            result.right[i] = level * right.filter(shared + width * this.noiseSource.next());
        }
        return this.paste(result, layer);
    }

    public debris(layer: DebrisLayer): this {
        for (let grain = 0; grain < layer.count; grain++) {
            const progress = Math.pow(this.fraction(), DEBRIS_CROWDING), hz = layer.lowestHz * Math.pow(layer.highestHz / layer.lowestHz, this.fraction());
            this.noise({
                mode: FilterMode.BandPass, from: hz, to: hz, bend: FULL, resonance: layer.resonance, decay: layer.decay * (HALF + this.fraction()),
                gain: layer.gain * (FULL - DEBRIS_FADE * progress) * (HALF + HALF * this.fraction()), start: layer.start + layer.span * progress, pan: HALF * this.noiseSource.next(),
            });
        }
        return this;
    }

    public play(voice: Voice, noteName: string, note: PlayedNote): this {
        return this.playHz(voice, hzOf(midiOf(noteName)), note);
    }

    public playHz(voice: Voice, hz: number, note: PlayedNote): this {
        return this.paste(voice({hz, holdSeconds: note.hold, velocity: note.velocity ?? FULL_VELOCITY}, this.noiseSource), note);
    }

    public phrase(voice: Voice, noteNames: readonly string[], noteSeconds: readonly number[], gain: number, start: number = SILENCE): this {
        let at = start;
        noteNames.forEach((names, index) => {
            for (const name of names.split("+")) this.play(voice, name, {gain, start: at, hold: noteSeconds[index]});
            at += noteSeconds[index];
        });
        return this;
    }

    public add(draw: (noise: SeededNoise) => StereoBuffer, placement: Placement): this {
        return this.paste(draw(this.noiseSource), placement);
    }

    public through(change: (buffer: StereoBuffer) => StereoBuffer): this {
        this.buffer = change(this.buffer);
        return this;
    }

    public drive(amount: number): this {
        for (const channel of [this.buffer.left, this.buffer.right]) for (let i = 0; i < channel.length; i++) channel[i] = Math.tanh(amount * channel[i]) / amount;
        return this;
    }

    public cut(mode: FilterMode, hz: number): this {
        filterInPlace(this.buffer.left, mode, hz);
        filterInPlace(this.buffer.right, mode, hz);
        return this;
    }

    public room(settings: RoomSettings, wetGain: number): this {
        this.buffer = reverbTail(this.buffer, settings, wetGain, this.buffer.length);
        return this;
    }

    public echo(delaySeconds: number, gain: number, repeats: number): this {
        const dry = this.buffer, mixed = new StereoBuffer(dry.length);
        for (let repeat = 0; repeat <= repeats; repeat++) {
            const pan = repeat === 0 ? CENTRE_PAN : HALF * (repeat % 2 === 0 ? FULL : -FULL);
            mixCut(mixed, dry, samplesIn(delaySeconds * repeat), Math.pow(gain, repeat), pan);
        }
        this.buffer = mixed;
        return this;
    }

    public finished(): StereoBuffer {
        return this.buffer;
    }

    private fraction(): number {
        return HALF * (this.noiseSource.next() + FULL);
    }

    private layerSamples(layer: LayerTiming): Float32Array {
        const seconds = (layer.attack ?? DEFAULT_ATTACK_SECONDS) + (layer.hold ?? SILENCE) + layer.decay * INAUDIBLE_DECAYS;
        return new Float32Array(samplesIn(Math.min(seconds, this.seconds - (layer.start ?? SILENCE))));
    }

    private level(layer: LayerTiming, at: number): number {
        const attack = layer.attack ?? DEFAULT_ATTACK_SECONDS, fading = at - attack - (layer.hold ?? SILENCE);
        return smoothRise(at, attack) * (fading > SILENCE ? decayOf(fading, layer.decay) : FULL);
    }

    private bentHz(layer: ToneLayer | NoiseLayer, at: number): number {
        return layer.to * Math.pow(layer.from / layer.to, decayOf(at, layer.bend));
    }

    private paste(source: StereoBuffer, timing: Placement): this {
        mixCut(this.buffer, source, samplesIn(timing.start ?? SILENCE), timing.gain, timing.pan ?? CENTRE_PAN);
        return this;
    }
}
