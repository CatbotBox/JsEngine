import {envelopeLevel} from "../envelope";
import type {Envelope} from "../envelope";
import {FilterMode, StateVariableFilter} from "../filters";
import {ratioOfCents, ratioOfOctaves, ratioOfSemitones, RENDER_RATE_HZ, samplesIn} from "../renderRate";
import {panGains, StereoBuffer} from "../stereoBuffer";
import type {SeededNoise} from "../synthNoise";
import {tableSample} from "../wavetable";
import type {Wavetable} from "../wavetable";
import type {Voice, VoiceNote} from "./voice";

export interface OscillatorLayer {
    readonly wave: Wavetable;
    readonly gain: number;
    readonly semitones?: number;
    readonly copies?: number;
    readonly spreadCents?: number;
    readonly width?: number;
}

export interface VoiceFilter {
    readonly cutoffHz: number;
    readonly keyTracking: number;
    readonly resonance: number;
    readonly envelopeOctaves: number;
    readonly velocityOctaves: number;
    readonly envelope: Envelope;
}

export interface Vibrato {
    readonly semitones: number;
    readonly hz: number;
    readonly delaySeconds: number;
    readonly fadeSeconds: number;
}

export interface SynthVoiceSettings {
    readonly layers: readonly OscillatorLayer[];
    readonly amplitude: Envelope;
    readonly filter: VoiceFilter;
    readonly vibrato?: Vibrato;
    readonly breathGain?: number;
    readonly drive?: number;
    readonly scoopSemitones?: number;
    readonly phasesLocked?: boolean;
}

const KEY_TRACKING_CENTRE_HZ = 261.63;
const CONTROL_SAMPLES = 16;
const DRIFT_CENTS = 2.5;
const SCOOP_SECONDS = 0.035;
const SINGLE = 1;
const NO_SPREAD = 0;
const CENTRED = 0.5;
const SPAN = 2;
const SILENCE = 0;
const FULL = 1;
const SOFTEST_LOUDNESS = 0.35;
const TWO_PI = 2 * Math.PI;

function vibratoSemitones(seconds: number, vibrato: Vibrato | undefined): number {
    if (vibrato === undefined || seconds < vibrato.delaySeconds) return SILENCE;
    const since = seconds - vibrato.delaySeconds;
    return Math.min(FULL, since / vibrato.fadeSeconds) * vibrato.semitones * Math.sin(TWO_PI * vibrato.hz * since);
}

function pitchCurve(controls: number, settings: SynthVoiceSettings, driftCents: number): Float64Array {
    const curve = new Float64Array(controls), scoop = settings.scoopSemitones ?? SILENCE;
    for (let control = 0; control < controls; control++) {
        const seconds = control * CONTROL_SAMPLES / RENDER_RATE_HZ;
        const semitones = vibratoSemitones(seconds, settings.vibrato) - scoop * Math.exp(-seconds / SCOOP_SECONDS);
        curve[control] = ratioOfSemitones(semitones) * ratioOfCents(driftCents);
    }
    return curve;
}

function addLayer(target: StereoBuffer, layer: OscillatorLayer, note: VoiceNote, pitches: Float64Array, noise: SeededNoise, phasesLocked: boolean): void {
    const copies = layer.copies ?? SINGLE, baseHz = note.hz * ratioOfSemitones(layer.semitones ?? NO_SPREAD);
    const table = layer.wave.tableFor(baseHz), gain = layer.gain / Math.sqrt(copies);
    for (let copy = 0; copy < copies; copy++) {
        const place = copies === SINGLE ? SILENCE : SPAN * (copy / (copies - SINGLE) - CENTRED);
        const pan = panGains(place * (layer.width ?? NO_SPREAD));
        const cyclesPerSample = baseHz * ratioOfCents(place * CENTRED * (layer.spreadCents ?? NO_SPREAD)) / RENDER_RATE_HZ;
        let phase = phasesLocked ? SILENCE : CENTRED * (noise.next() + FULL);
        for (let i = 0; i < target.length; i++) {
            const sample = gain * tableSample(table, phase);
            target.left[i] += pan.left * sample;
            target.right[i] += pan.right * sample;
            phase += cyclesPerSample * pitches[(i / CONTROL_SAMPLES) | 0];
            phase -= Math.floor(phase);
        }
    }
}

function shapeChannel(samples: Float32Array, note: VoiceNote, settings: SynthVoiceSettings): void {
    const {filter: shape, drive} = settings, keyed = Math.pow(note.hz / KEY_TRACKING_CENTRE_HZ, shape.keyTracking);
    const baseHz = shape.cutoffHz * keyed * ratioOfOctaves(shape.velocityOctaves * (note.velocity - FULL));
    const first = new StateVariableFilter(FilterMode.LowPass, baseHz, shape.resonance), second = new StateVariableFilter(FilterMode.LowPass, baseHz, CENTRED);
    const loudness = SOFTEST_LOUDNESS + (FULL - SOFTEST_LOUDNESS) * note.velocity;
    for (let i = 0; i < samples.length; i++) {
        const seconds = i / RENDER_RATE_HZ;
        if (i % CONTROL_SAMPLES === SILENCE) {
            const cutoffHz = baseHz * ratioOfOctaves(shape.envelopeOctaves * envelopeLevel(seconds, note.holdSeconds, shape.envelope));
            first.tune(cutoffHz, shape.resonance);
            second.tune(cutoffHz, CENTRED);
        }
        const filtered = second.filter(first.filter(samples[i])) * loudness * note.velocity * envelopeLevel(seconds, note.holdSeconds, settings.amplitude);
        samples[i] = drive === undefined ? filtered : Math.tanh(drive * filtered) / drive;
    }
}

export function synthVoice(settings: SynthVoiceSettings): Voice {
    return (note, noise) => {
        const buffer = new StereoBuffer(samplesIn(note.holdSeconds + settings.amplitude.releaseSeconds));
        const pitches = pitchCurve(Math.ceil(buffer.length / CONTROL_SAMPLES), settings, DRIFT_CENTS * noise.next());
        for (const layer of settings.layers) addLayer(buffer, layer, note, pitches, noise, settings.phasesLocked ?? false);
        const breath = settings.breathGain ?? SILENCE;
        if (breath > SILENCE) {
            for (let i = 0; i < buffer.length; i++) {
                buffer.left[i] += breath * noise.next();
                buffer.right[i] += breath * noise.next();
            }
        }
        shapeChannel(buffer.left, note, settings);
        shapeChannel(buffer.right, note, settings);
        return buffer;
    };
}
