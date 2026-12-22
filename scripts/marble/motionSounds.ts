import {
    exponentialDecay,
    exponentialSweepHz,
    FULL_GAIN,
    normalizeToPeak,
    sampleCountOf,
    secondsAt,
    sineWave,
    triangleWave,
    TWO_PI,
} from "../audio/soundSynth";
import {OnePoleLowPass} from "../audio/synthNoise";
import type {SeededNoise} from "../audio/synthNoise";

const JUMP_SECONDS = 0.42;
const JUMP_START_HZ = 210;
const JUMP_END_HZ = 840;
const JUMP_WOBBLE_HZ = 17;
const JUMP_WOBBLE_CYCLES = 0.7;
const JUMP_DECAY_SECONDS = 0.15;
const JUMP_OVERTONE_RATIO = 2;
const JUMP_OVERTONE_GAIN = 0.25;

const LANDING_SECONDS = 0.18;
const LANDING_START_HZ = 230;
const LANDING_END_HZ = 90;
const LANDING_DECAY_SECONDS = 0.05;
const LANDING_NOISE_SMOOTHING = 0.18;
const LANDING_NOISE_GAIN = 0.9;
const LANDING_NOISE_DECAY_SECONDS = 0.03;

const BELT_LOOP_SECONDS = 1;
const BELT_HUM_CYCLES = [55, 110, 165];
const BELT_HUM_GAINS = [1, 0.45, 0.15];
const BELT_SWAY_CYCLES = 2;
const BELT_SWAY_DEPTH = 0.15;
const BELT_CLACKS = 8;
const BELT_CLACK_HZ = 320;
const BELT_CLACK_DECAY_SECONDS = 0.018;
const BELT_CLACK_GAIN = 0.7;

const NOTHING = 0;
const ONE_SAMPLE = 1;

export function jumpSamples(): Float32Array {
    const samples = new Float32Array(sampleCountOf(JUMP_SECONDS));
    let phaseCycles = NOTHING;
    for (let i = 0; i < samples.length; i++) {
        const seconds = secondsAt(i), decay = exponentialDecay(seconds, JUMP_DECAY_SECONDS);
        phaseCycles += exponentialSweepHz(JUMP_START_HZ, JUMP_END_HZ, i / samples.length) * secondsAt(ONE_SAMPLE);
        const wobbling = phaseCycles + JUMP_WOBBLE_CYCLES * decay * Math.sin(TWO_PI * JUMP_WOBBLE_HZ * seconds);
        samples[i] = decay * (triangleWave(wobbling) + JUMP_OVERTONE_GAIN * sineWave(wobbling * JUMP_OVERTONE_RATIO));
    }
    return normalizeToPeak(samples);
}

export function jumpLandingSamples(noise: SeededNoise): Float32Array {
    const samples = new Float32Array(sampleCountOf(LANDING_SECONDS)), thud = new OnePoleLowPass(LANDING_NOISE_SMOOTHING);
    let phaseCycles = NOTHING;
    for (let i = 0; i < samples.length; i++) {
        const seconds = secondsAt(i);
        phaseCycles += exponentialSweepHz(LANDING_START_HZ, LANDING_END_HZ, i / samples.length) * secondsAt(ONE_SAMPLE);
        samples[i] = exponentialDecay(seconds, LANDING_DECAY_SECONDS) * sineWave(phaseCycles)
            + LANDING_NOISE_GAIN * exponentialDecay(seconds, LANDING_NOISE_DECAY_SECONDS) * thud.filter(noise.next());
    }
    return normalizeToPeak(samples);
}

export function conveyorLoopSamples(): Float32Array {
    const samples = new Float32Array(sampleCountOf(BELT_LOOP_SECONDS)), clackSeconds = BELT_LOOP_SECONDS / BELT_CLACKS;
    for (let i = 0; i < samples.length; i++) {
        const seconds = secondsAt(i), sway = FULL_GAIN + BELT_SWAY_DEPTH * sineWave(BELT_SWAY_CYCLES * seconds);
        let hum = NOTHING;
        for (let partial = 0; partial < BELT_HUM_CYCLES.length; partial++) hum += BELT_HUM_GAINS[partial] * sineWave(BELT_HUM_CYCLES[partial] * seconds);
        const sinceClack = seconds % clackSeconds;
        samples[i] = sway * hum + BELT_CLACK_GAIN * exponentialDecay(sinceClack, BELT_CLACK_DECAY_SECONDS) * sineWave(BELT_CLACK_HZ * sinceClack);
    }
    return normalizeToPeak(samples);
}
