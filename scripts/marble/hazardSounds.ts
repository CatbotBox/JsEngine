import {
    addNote,
    exponentialDecay,
    exponentialSweepHz,
    FULL_GAIN,
    normalizeToPeak,
    sampleCountOf,
    secondsAt,
    sineWave,
    triangleWave,
} from "../audio/soundSynth";
import type {NoteEnvelope} from "../audio/soundSynth";
import {OnePoleLowPass} from "../audio/synthNoise";
import type {SeededNoise} from "../audio/synthNoise";

const A5_HZ = 880;
const E6_HZ = 1318.51;
const SWITCH_SECONDS = 0.22;
const SWITCH_CLICK_GAIN = 0.6;
const SWITCH_CLICK_DECAY_SECONDS = 0.005;
const SWITCH_NOTES_HZ = [A5_HZ, E6_HZ];
const SWITCH_NOTE_STARTS_SECONDS = [0.01, 0.07];
const SWITCH_NOTE_SECONDS = 0.14;
const SWITCH_NOTE_GAIN = 0.5;
const SWITCH_ENVELOPE: NoteEnvelope = {attackSeconds: 0.003, releaseSeconds: 0.1};

const TICK_SECONDS = 0.05;
const TICK_HZ = 1900;
const TICK_DECAY_SECONDS = 0.008;
const TICK_CLICK_GAIN = 0.3;

const GATE_SECONDS = 0.38;
const GATE_START_HZ = 190;
const GATE_END_HZ = 70;
const GATE_FADE_SECONDS = 0.14;
const GATE_RUMBLE_SMOOTHING = 0.08;
const GATE_RUMBLE_GAIN = 0.8;

const SWEEPER_SECONDS = 0.16;
const SWEEPER_START_HZ = 320;
const SWEEPER_END_HZ = 140;
const SWEEPER_DECAY_SECONDS = 0.045;
const SWEEPER_NOISE_SMOOTHING = 0.25;
const SWEEPER_NOISE_GAIN = 0.7;
const SWEEPER_NOISE_DECAY_SECONDS = 0.02;

const NOTHING = 0;
const ONE_SAMPLE = 1;

export function switchOnSamples(noise: SeededNoise): Float32Array {
    const samples = new Float32Array(sampleCountOf(SWITCH_SECONDS)), noteLength = sampleCountOf(SWITCH_NOTE_SECONDS);
    for (let i = 0; i < samples.length; i++) samples[i] = SWITCH_CLICK_GAIN * exponentialDecay(secondsAt(i), SWITCH_CLICK_DECAY_SECONDS) * noise.next();
    for (let note = 0; note < SWITCH_NOTES_HZ.length; note++) {
        const start = sampleCountOf(SWITCH_NOTE_STARTS_SECONDS[note]), length = Math.min(noteLength, samples.length - start);
        addNote(samples, start, length, SWITCH_NOTES_HZ[note], SWITCH_NOTE_GAIN, triangleWave, SWITCH_ENVELOPE);
    }
    return normalizeToPeak(samples);
}

export function switchTickSamples(noise: SeededNoise): Float32Array {
    const samples = new Float32Array(sampleCountOf(TICK_SECONDS));
    for (let i = 0; i < samples.length; i++) {
        const seconds = secondsAt(i), decay = exponentialDecay(seconds, TICK_DECAY_SECONDS);
        samples[i] = decay * (sineWave(TICK_HZ * seconds) + TICK_CLICK_GAIN * noise.next());
    }
    return normalizeToPeak(samples);
}

export function gateCloseSamples(noise: SeededNoise): Float32Array {
    const samples = new Float32Array(sampleCountOf(GATE_SECONDS)), rumble = new OnePoleLowPass(GATE_RUMBLE_SMOOTHING);
    let phaseCycles = NOTHING;
    for (let i = 0; i < samples.length; i++) {
        const seconds = secondsAt(i), progress = i / samples.length;
        phaseCycles += exponentialSweepHz(GATE_START_HZ, GATE_END_HZ, progress) * secondsAt(ONE_SAMPLE);
        const fade = Math.min(FULL_GAIN, (GATE_SECONDS - seconds) / GATE_FADE_SECONDS);
        samples[i] = fade * (triangleWave(phaseCycles) + GATE_RUMBLE_GAIN * rumble.filter(noise.next()));
    }
    return normalizeToPeak(samples);
}

export function sweeperHitSamples(noise: SeededNoise): Float32Array {
    const samples = new Float32Array(sampleCountOf(SWEEPER_SECONDS)), thud = new OnePoleLowPass(SWEEPER_NOISE_SMOOTHING);
    let phaseCycles = NOTHING;
    for (let i = 0; i < samples.length; i++) {
        const seconds = secondsAt(i);
        phaseCycles += exponentialSweepHz(SWEEPER_START_HZ, SWEEPER_END_HZ, i / samples.length) * secondsAt(ONE_SAMPLE);
        const body = exponentialDecay(seconds, SWEEPER_DECAY_SECONDS) * sineWave(phaseCycles);
        samples[i] = body + SWEEPER_NOISE_GAIN * exponentialDecay(seconds, SWEEPER_NOISE_DECAY_SECONDS) * thud.filter(noise.next());
    }
    return normalizeToPeak(samples);
}
