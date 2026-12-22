import type * as FileSystem from "fs";
import {exponentialDecay, exponentialSweepHz, normalizeToPeak, SAMPLE_RATE_HZ, sampleCountOf, secondsAt, sineWave, triangleWave, writeSound} from "../audio/soundSynth";
import {OnePoleLowPass, SeededNoise} from "../audio/synthNoise";

const SOUNDS_DIRECTORY = "demo/shopkeeper/sounds";
const NOISE_SEED = 20261209;

const C4_HZ = 261.63;
const E_FLAT_4_HZ = 311.13;
const G4_HZ = 392.0;
const C5_HZ = 523.25;
const E5_HZ = 659.25;
const G5_HZ = 783.99;
const C6_HZ = 1046.5;
const E6_HZ = 1318.51;
const G6_HZ = 1567.98;
const B6_HZ = 1975.53;
const C7_HZ = 2093.0;
const E7_HZ = 2637.02;

const BELL_PARTIAL_RATIO = 2.76;
const BELL_PARTIAL_GAIN = 0.35;
const BELL_PARTIAL_DECAY_FRACTION = 0.4;

interface Strike {
    readonly startSeconds: number;
    readonly frequencyHz: number;
    readonly decaySeconds: number;
    readonly gain: number;
}

interface Glide {
    readonly seconds: number;
    readonly startHz: number;
    readonly endHz: number;
}

const DOOR_BELL_SECONDS = 1.1;
const DOOR_BELL_STRIKES: readonly Strike[] = [
    {startSeconds: 0, frequencyHz: E6_HZ, decaySeconds: 0.35, gain: 1},
    {startSeconds: 0.16, frequencyHz: C6_HZ, decaySeconds: 0.45, gain: 0.9},
];

const SALE_SECONDS = 0.5;
const SALE_STRIKES: readonly Strike[] = [
    {startSeconds: 0, frequencyHz: B6_HZ, decaySeconds: 0.06, gain: 0.8},
    {startSeconds: 0.07, frequencyHz: E7_HZ, decaySeconds: 0.08, gain: 1},
    {startSeconds: 0.13, frequencyHz: B6_HZ, decaySeconds: 0.12, gain: 0.6},
];

const GREAT_SALE_SECONDS = 1;
const GREAT_SALE_NOTE_GAP_SECONDS = 0.075;
const GREAT_SALE_NOTES_HZ: readonly number[] = [G5_HZ, C6_HZ, E6_HZ, G6_HZ];
const GREAT_SALE_NOTE_DECAY_SECONDS = 0.14;
const GREAT_SALE_LAST_NOTE_DECAY_SECONDS = 0.35;

const GOAL_SECONDS = 0.9;
const GOAL_STRIKES: readonly Strike[] = [
    {startSeconds: 0, frequencyHz: G5_HZ, decaySeconds: 0.12, gain: 0.7},
    {startSeconds: 0.1, frequencyHz: C6_HZ, decaySeconds: 0.14, gain: 0.8},
    {startSeconds: 0.2, frequencyHz: G6_HZ, decaySeconds: 0.4, gain: 1},
];

const DAY_OVER_SECONDS = 1.4;
const DAY_OVER_NOTE_GAP_SECONDS = 0.14;
const DAY_OVER_NOTES_HZ: readonly number[] = [C5_HZ, E5_HZ, G5_HZ, C6_HZ];
const DAY_OVER_DECAY_SECONDS = 0.5;

const DEED_SECONDS = 2.2;
const DEED_RUN_GAP_SECONDS = 0.09;
const DEED_RUN_NOTES_HZ: readonly number[] = [C5_HZ, E5_HZ, G5_HZ];
const DEED_RUN_DECAY_SECONDS = 0.18;
const DEED_CHORD_START_SECONDS = 0.3;
const DEED_CHORD_NOTES_HZ: readonly number[] = [C6_HZ, E6_HZ, G6_HZ];
const DEED_CHORD_DECAY_SECONDS = 0.8;
const DEED_CHORD_NOTE_GAIN = 0.7;
const DEED_SPARKLE_START_SECONDS = 0.55;
const DEED_SPARKLE_GAP_SECONDS = 0.07;
const DEED_SPARKLE_NOTES_HZ: readonly number[] = [G6_HZ, C7_HZ, E7_HZ];
const DEED_SPARKLE_DECAY_SECONDS = 0.12;
const DEED_SPARKLE_GAIN = 0.35;

const HAGGLE_GLIDE: Glide = {seconds: 0.14, startHz: 300, endHz: 440};
const WALK_OUT_GLIDE: Glide = {seconds: 0.22, startHz: 330, endHz: 190};
const STORM_OUT_STOMP_GAP_SECONDS = 0.13;
const STORM_OUT_STOMPS_HZ: readonly number[] = [260, 210, 165];
const STORM_OUT_STOMP_END_RATIO = 0.45;
const STORM_OUT_STOMP_SECONDS = 0.2;
const GLIDE_DECAY_SECONDS = 0.12;

const BANKRUPT_NOTE_SECONDS = 0.28;
const BANKRUPT_NOTES_HZ: readonly number[] = [G4_HZ, E_FLAT_4_HZ, C4_HZ];
const BANKRUPT_LAST_NOTE_HOLD = 2;
const BANKRUPT_DECAY_SECONDS = 0.3;

const RESTOCK_SECONDS = 0.25;
const RESTOCK_THUD_HZ = 140;
const RESTOCK_THUD_DECAY_SECONDS = 0.05;
const RESTOCK_CLICK_DECAY_SECONDS = 0.012;
const RESTOCK_CLICK_SMOOTHING = 0.5;
const RESTOCK_CLICK_GAIN = 0.6;

function struck(seconds: number, strikes: readonly Strike[]): Float32Array {
    const samples = new Float32Array(sampleCountOf(seconds));
    for (const strike of strikes) {
        const start = sampleCountOf(strike.startSeconds);
        for (let i = start; i < samples.length; i++) {
            const t = secondsAt(i - start);
            const partial = BELL_PARTIAL_GAIN * exponentialDecay(t, strike.decaySeconds * BELL_PARTIAL_DECAY_FRACTION) * sineWave(strike.frequencyHz * BELL_PARTIAL_RATIO * t);
            samples[i] += strike.gain * (exponentialDecay(t, strike.decaySeconds) * sineWave(strike.frequencyHz * t) + partial);
        }
    }
    return normalizeToPeak(samples);
}

function glided(glide: Glide): Float32Array {
    const samples = new Float32Array(sampleCountOf(glide.seconds));
    let phaseCycles = 0;
    for (let i = 0; i < samples.length; i++) {
        phaseCycles += exponentialSweepHz(glide.startHz, glide.endHz, i / samples.length) / SAMPLE_RATE_HZ;
        samples[i] = exponentialDecay(secondsAt(i), GLIDE_DECAY_SECONDS) * triangleWave(phaseCycles);
    }
    return normalizeToPeak(samples);
}

function stormOutSamples(): Float32Array {
    const samples = new Float32Array(sampleCountOf(STORM_OUT_STOMP_GAP_SECONDS * (STORM_OUT_STOMPS_HZ.length - 1) + STORM_OUT_STOMP_SECONDS));
    STORM_OUT_STOMPS_HZ.forEach((startHz, index) => {
        const stomp = glided({seconds: STORM_OUT_STOMP_SECONDS, startHz, endHz: startHz * STORM_OUT_STOMP_END_RATIO}), start = sampleCountOf(index * STORM_OUT_STOMP_GAP_SECONDS);
        for (let i = 0; i < stomp.length && start + i < samples.length; i++) samples[start + i] += stomp[i];
    });
    return normalizeToPeak(samples);
}

function greatSaleSamples(): Float32Array {
    const run = GREAT_SALE_NOTES_HZ.map((frequencyHz, index) => ({startSeconds: index * GREAT_SALE_NOTE_GAP_SECONDS, frequencyHz, decaySeconds: GREAT_SALE_NOTE_DECAY_SECONDS, gain: 1}));
    const last = {startSeconds: GREAT_SALE_NOTES_HZ.length * GREAT_SALE_NOTE_GAP_SECONDS, frequencyHz: C7_HZ, decaySeconds: GREAT_SALE_LAST_NOTE_DECAY_SECONDS, gain: 1};
    return struck(GREAT_SALE_SECONDS, [...run, last]);
}

function dayOverSamples(): Float32Array {
    return struck(DAY_OVER_SECONDS, DAY_OVER_NOTES_HZ.map((frequencyHz, index) => ({startSeconds: index * DAY_OVER_NOTE_GAP_SECONDS, frequencyHz, decaySeconds: DAY_OVER_DECAY_SECONDS, gain: 1})));
}

function deedSamples(): Float32Array {
    const run = DEED_RUN_NOTES_HZ.map((frequencyHz, index) => ({startSeconds: index * DEED_RUN_GAP_SECONDS, frequencyHz, decaySeconds: DEED_RUN_DECAY_SECONDS, gain: 1}));
    const chord = DEED_CHORD_NOTES_HZ.map(frequencyHz => ({startSeconds: DEED_CHORD_START_SECONDS, frequencyHz, decaySeconds: DEED_CHORD_DECAY_SECONDS, gain: DEED_CHORD_NOTE_GAIN}));
    const sparkle = DEED_SPARKLE_NOTES_HZ.map((frequencyHz, index) => ({startSeconds: DEED_SPARKLE_START_SECONDS + index * DEED_SPARKLE_GAP_SECONDS, frequencyHz, decaySeconds: DEED_SPARKLE_DECAY_SECONDS, gain: DEED_SPARKLE_GAIN}));
    return struck(DEED_SECONDS, [...run, ...chord, ...sparkle]);
}

function bankruptSamples(): Float32Array {
    const noteSamples = sampleCountOf(BANKRUPT_NOTE_SECONDS);
    const samples = new Float32Array(noteSamples * (BANKRUPT_NOTES_HZ.length - 1 + BANKRUPT_LAST_NOTE_HOLD));
    BANKRUPT_NOTES_HZ.forEach((frequencyHz, index) => {
        const start = index * noteSamples;
        for (let i = start; i < samples.length; i++) {
            const t = secondsAt(i - start);
            samples[i] += exponentialDecay(t, BANKRUPT_DECAY_SECONDS) * triangleWave(frequencyHz * t);
        }
    });
    return normalizeToPeak(samples);
}

function restockSamples(): Float32Array {
    const noise = new SeededNoise(NOISE_SEED), lowPass = new OnePoleLowPass(RESTOCK_CLICK_SMOOTHING);
    const samples = new Float32Array(sampleCountOf(RESTOCK_SECONDS));
    for (let i = 0; i < samples.length; i++) {
        const t = secondsAt(i);
        const click = RESTOCK_CLICK_GAIN * exponentialDecay(t, RESTOCK_CLICK_DECAY_SECONDS) * lowPass.filter(noise.next());
        samples[i] = exponentialDecay(t, RESTOCK_THUD_DECAY_SECONDS) * sineWave(RESTOCK_THUD_HZ * t) + click;
    }
    return normalizeToPeak(samples);
}

export function writeShopkeeperSounds(fs: typeof FileSystem): readonly string[] {
    const sounds: readonly [string, Float32Array][] = [
        ["doorBell.wav", struck(DOOR_BELL_SECONDS, DOOR_BELL_STRIKES)],
        ["sale.wav", struck(SALE_SECONDS, SALE_STRIKES)],
        ["greatSale.wav", greatSaleSamples()],
        ["haggle.wav", glided(HAGGLE_GLIDE)],
        ["walkOut.wav", glided(WALK_OUT_GLIDE)],
        ["stormOut.wav", stormOutSamples()],
        ["restock.wav", restockSamples()],
        ["dayOver.wav", dayOverSamples()],
        ["bankrupt.wav", bankruptSamples()],
        ["deed.wav", deedSamples()],
        ["goal.wav", struck(GOAL_SECONDS, GOAL_STRIKES)],
    ];
    return sounds.map(([name, samples]) => {
        const path = `${SOUNDS_DIRECTORY}/${name}`;
        writeSound(fs, path, samples);
        return path;
    });
}
