import type * as FileSystem from "fs";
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
    TWO_PI,
    writeSound,
} from "../audio/soundSynth";
import type {NoteEnvelope} from "../audio/soundSynth";
import {SeededNoise} from "../audio/synthNoise";
import {gateCloseSamples, sweeperHitSamples, switchOnSamples, switchTickSamples} from "./hazardSounds";
import {conveyorLoopSamples, jumpLandingSamples, jumpSamples} from "./motionSounds";
import {medalWonSamples, newBestSamples} from "./resultSounds";
import {boostSamples, bumperSamples, gemSamples} from "./pieceSounds";

const SOUNDS_DIRECTORY = "demo/marble/sounds";
const NOISE_SEED = 20261209;

const E5_HZ = 659.25;
const B5_HZ = 987.77;
const C5_HZ = 523.25;
const G5_HZ = 783.99;
const C6_HZ = 1046.5;
const B4_HZ = 493.88;
const A3_HZ = 220;
const F3_HZ = 174.61;

const CHECKPOINT_NOTES_HZ = [E5_HZ, B5_HZ];
const CHECKPOINT_NOTE_SECONDS = [0.09, 0.26];
const CHECKPOINT_ENVELOPE: NoteEnvelope = {attackSeconds: 0.004, releaseSeconds: 0.2};

const GOAL_NOTES_HZ = [C5_HZ, E5_HZ, G5_HZ, C6_HZ];
const GOAL_NOTE_SECONDS = [0.1, 0.1, 0.1, 0.5];
const GOAL_ENVELOPE: NoteEnvelope = {attackSeconds: 0.004, releaseSeconds: 0.3};

const FALL_SECONDS = 0.6;
const FALL_START_HZ = 640;
const FALL_END_HZ = 110;
const FALL_FADE_SECONDS = 0.25;

const BUMP_SECONDS = 0.09;
const BUMP_START_HZ = 170;
const BUMP_END_HZ = 70;
const BUMP_DECAY_SECONDS = 0.025;
const BUMP_CLICK_GAIN = 0.35;
const BUMP_CLICK_DECAY_SECONDS = 0.006;

const ROLL_LOOP_SECONDS = 1;
const ROLL_LOWEST_CYCLES = 30;
const ROLL_HIGHEST_CYCLES = 260;
const ROLL_CYCLE_STEP = 3;

const MENU_MOVE_SECONDS = 0.045;
const MENU_MOVE_START_HZ = 1250;
const MENU_MOVE_END_HZ = 950;
const MENU_MOVE_DECAY_SECONDS = 0.015;

const MENU_CONFIRM_NOTES_HZ = [G5_HZ, C6_HZ];
const MENU_CONFIRM_NOTE_SECONDS = [0.05, 0.1];
const MENU_CONFIRM_ENVELOPE: NoteEnvelope = {attackSeconds: 0.003, releaseSeconds: 0.06};

const MENU_BACK_NOTES_HZ = [E5_HZ, B4_HZ];
const MENU_BACK_NOTE_SECONDS = [0.05, 0.09];
const MENU_BACK_ENVELOPE: NoteEnvelope = {attackSeconds: 0.003, releaseSeconds: 0.05};

const MENU_DENIED_NOTES_HZ = [A3_HZ, F3_HZ];
const MENU_DENIED_NOTE_SECONDS = [0.07, 0.12];
const MENU_DENIED_ENVELOPE: NoteEnvelope = {attackSeconds: 0.004, releaseSeconds: 0.05};

function phraseSamples(notesHz: readonly number[], noteSeconds: readonly number[], envelope: NoteEnvelope): Float32Array {
    const noteSamples = noteSeconds.map(sampleCountOf);
    const samples = new Float32Array(noteSamples.reduce((total, length) => total + length, 0));
    let start = 0;
    for (let note = 0; note < notesHz.length; note++) {
        addNote(samples, start, noteSamples[note], notesHz[note], FULL_GAIN, triangleWave, envelope);
        start += noteSamples[note];
    }
    return normalizeToPeak(samples);
}

function fallSamples(): Float32Array {
    const samples = new Float32Array(sampleCountOf(FALL_SECONDS));
    let phaseCycles = 0;
    for (let i = 0; i < samples.length; i++) {
        const seconds = secondsAt(i), progress = i / samples.length;
        phaseCycles += exponentialSweepHz(FALL_START_HZ, FALL_END_HZ, progress) * secondsAt(1);
        const fade = Math.min(FULL_GAIN, (FALL_SECONDS - seconds) / FALL_FADE_SECONDS);
        samples[i] = fade * triangleWave(phaseCycles);
    }
    return normalizeToPeak(samples);
}

function bumpSamples(noise: SeededNoise): Float32Array {
    const samples = new Float32Array(sampleCountOf(BUMP_SECONDS));
    let phaseCycles = 0;
    for (let i = 0; i < samples.length; i++) {
        const seconds = secondsAt(i), progress = i / samples.length;
        phaseCycles += exponentialSweepHz(BUMP_START_HZ, BUMP_END_HZ, progress) * secondsAt(1);
        const thump = exponentialDecay(seconds, BUMP_DECAY_SECONDS) * sineWave(phaseCycles);
        const click = BUMP_CLICK_GAIN * exponentialDecay(seconds, BUMP_CLICK_DECAY_SECONDS) * noise.next();
        samples[i] = thump + click;
    }
    return normalizeToPeak(samples);
}

function menuMoveSamples(): Float32Array {
    const samples = new Float32Array(sampleCountOf(MENU_MOVE_SECONDS));
    let phaseCycles = 0;
    for (let i = 0; i < samples.length; i++) {
        phaseCycles += exponentialSweepHz(MENU_MOVE_START_HZ, MENU_MOVE_END_HZ, i / samples.length) * secondsAt(1);
        samples[i] = exponentialDecay(secondsAt(i), MENU_MOVE_DECAY_SECONDS) * triangleWave(phaseCycles);
    }
    return normalizeToPeak(samples);
}

function rollLoopSamples(noise: SeededNoise): Float32Array {
    const samples = new Float32Array(sampleCountOf(ROLL_LOOP_SECONDS));
    for (let cycles = ROLL_LOWEST_CYCLES; cycles <= ROLL_HIGHEST_CYCLES; cycles += ROLL_CYCLE_STEP) {
        const frequencyHz = cycles / ROLL_LOOP_SECONDS, phase = TWO_PI * noise.next(), gain = ROLL_LOWEST_CYCLES / cycles;
        for (let i = 0; i < samples.length; i++) samples[i] += gain * Math.sin(TWO_PI * frequencyHz * secondsAt(i) + phase);
    }
    return normalizeToPeak(samples);
}

export function writeMarbleSounds(fs: typeof FileSystem): readonly string[] {
    const noise = new SeededNoise(NOISE_SEED);
    const sounds: readonly [string, Float32Array][] = [
        ["checkpoint.wav", phraseSamples(CHECKPOINT_NOTES_HZ, CHECKPOINT_NOTE_SECONDS, CHECKPOINT_ENVELOPE)],
        ["goal.wav", phraseSamples(GOAL_NOTES_HZ, GOAL_NOTE_SECONDS, GOAL_ENVELOPE)],
        ["fall.wav", fallSamples()],
        ["bump.wav", bumpSamples(noise)],
        ["roll.wav", rollLoopSamples(noise)],
        ["menuMove.wav", menuMoveSamples()],
        ["menuConfirm.wav", phraseSamples(MENU_CONFIRM_NOTES_HZ, MENU_CONFIRM_NOTE_SECONDS, MENU_CONFIRM_ENVELOPE)],
        ["menuBack.wav", phraseSamples(MENU_BACK_NOTES_HZ, MENU_BACK_NOTE_SECONDS, MENU_BACK_ENVELOPE)],
        ["menuDenied.wav", phraseSamples(MENU_DENIED_NOTES_HZ, MENU_DENIED_NOTE_SECONDS, MENU_DENIED_ENVELOPE)],
        ["gem.wav", gemSamples()],
        ["bumper.wav", bumperSamples(noise)],
        ["boost.wav", boostSamples(noise)],
        ["switchOn.wav", switchOnSamples(noise)],
        ["switchTick.wav", switchTickSamples(noise)],
        ["gateClose.wav", gateCloseSamples(noise)],
        ["sweeperHit.wav", sweeperHitSamples(noise)],
        ["medalWon.wav", medalWonSamples()],
        ["newBest.wav", newBestSamples()],
        ["jump.wav", jumpSamples()],
        ["jumpLanding.wav", jumpLandingSamples(noise)],
        ["conveyor.wav", conveyorLoopSamples()],
    ];
    return sounds.map(([file, samples]) => {
        const path = `${SOUNDS_DIRECTORY}/${file}`;
        writeSound(fs, path, samples);
        return path;
    });
}
