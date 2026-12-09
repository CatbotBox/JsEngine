import {addNote, attackReleaseGain, exponentialDecay, exponentialSweepHz, FULL_GAIN, normalizeToPeak, SAMPLE_RATE_HZ, sampleCountOf, secondsAt, triangleWave} from "./soundSynth";
import type {NoteEnvelope, Waveform} from "./soundSynth";
import {OnePoleLowPass} from "./synthNoise";
import type {SeededNoise} from "./synthNoise";

export interface Sweep {
    readonly startHz: number;
    readonly endHz: number;
}

export function sweptTone(samples: Float32Array, startHz: number, endHz: number, gain: number, decaySeconds: number, waveform: Waveform): void {
    let phaseCycles = 0;
    for (let i = 0; i < samples.length; i++) {
        samples[i] += gain * exponentialDecay(secondsAt(i), decaySeconds) * waveform(phaseCycles);
        phaseCycles += exponentialSweepHz(startHz, endHz, i / samples.length) / SAMPLE_RATE_HZ;
    }
}

export function decayingNoise(samples: Float32Array, noise: SeededNoise, smoothing: number, gain: number, decaySeconds: number): void {
    const lowPass = new OnePoleLowPass(smoothing);
    for (let i = 0; i < samples.length; i++) samples[i] += gain * exponentialDecay(secondsAt(i), decaySeconds) * lowPass.filter(noise.next());
}

export function shaped(samples: Float32Array, envelope: NoteEnvelope): Float32Array {
    const durationSeconds = secondsAt(samples.length);
    for (let i = 0; i < samples.length; i++) samples[i] *= attackReleaseGain(secondsAt(i), durationSeconds, envelope);
    return normalizeToPeak(samples);
}

export function phraseSamples(notesHz: readonly number[], noteSeconds: readonly number[], envelope: NoteEnvelope): Float32Array {
    const noteSamples = noteSeconds.map(sampleCountOf);
    const samples = new Float32Array(noteSamples.reduce((total, length) => total + length, 0));
    let start = 0;
    for (let note = 0; note < notesHz.length; note++) {
        addNote(samples, start, noteSamples[note], notesHz[note], FULL_GAIN, triangleWave, envelope);
        start += noteSamples[note];
    }
    return normalizeToPeak(samples);
}
