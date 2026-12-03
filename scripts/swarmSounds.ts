import type * as FileSystem from "fs";
import {
    addNote,
    attackReleaseGain,
    exponentialDecay,
    exponentialSweepHz,
    FULL_GAIN,
    normalizeToPeak,
    SAMPLE_RATE_HZ,
    sampleCountOf,
    secondsAt,
    sineWave,
    triangleWave,
    writeSound,
} from "./soundSynth";
import type {NoteEnvelope, Waveform} from "./soundSynth";
import {OnePoleLowPass, SeededNoise} from "./synthNoise";

const SOUNDS_DIRECTORY = "demo/swarm/sounds";
const NOISE_SEED = 20261130;

const C4_HZ = 261.63;
const E_FLAT_4_HZ = 311.13;
const F4_HZ = 349.23;
const G4_HZ = 392.0;
const A4_HZ = 440.0;
const B4_HZ = 493.88;
const C5_HZ = 523.25;
const D5_HZ = 587.33;
const E5_HZ = 659.25;
const G5_HZ = 783.99;
const A5_HZ = 880.0;
const B5_HZ = 987.77;
const C6_HZ = 1046.5;
const D6_HZ = 1174.66;
const E6_HZ = 1318.51;
const G6_HZ = 1567.98;
const F2_HZ = 87.31;
const G2_HZ = 98.0;
const A2_HZ = 110.0;
const C3_HZ = 130.81;
const OCTAVE_RATIO = 2;

const SHOOT_SECONDS = 0.08;
const SHOOT_START_HZ = 1600;
const SHOOT_END_HZ = 600;
const SHOOT_DECAY_SECONDS = 0.035;
const SHOOT_ENVELOPE: NoteEnvelope = {attackSeconds: 0.002, releaseSeconds: 0.01};

const HIT_SECONDS = 0.1;
const HIT_NOISE_SMOOTHING = 0.35;
const HIT_NOISE_GAIN = 1;
const HIT_THUMP_START_HZ = 180;
const HIT_THUMP_END_HZ = 90;
const HIT_THUMP_GAIN = 0.5;
const HIT_DECAY_SECONDS = 0.03;
const HIT_ENVELOPE: NoteEnvelope = {attackSeconds: 0.001, releaseSeconds: 0.015};

const BOMB_SECONDS = 0.6;
const BOMB_BOOM_START_HZ = 110;
const BOMB_BOOM_END_HZ = 35;
const BOMB_BOOM_GAIN = 1;
const BOMB_BOOM_DECAY_SECONDS = 0.25;
const BOMB_NOISE_SMOOTHING = 0.08;
const BOMB_NOISE_GAIN = 2.5;
const BOMB_NOISE_DECAY_SECONDS = 0.18;
const BOMB_ENVELOPE: NoteEnvelope = {attackSeconds: 0.003, releaseSeconds: 0.08};

const ENEMY_SHOT_SECONDS = 0.14;
const ENEMY_SHOT_START_HZ = 520;
const ENEMY_SHOT_END_HZ = 1100;
const ENEMY_SHOT_DECAY_SECONDS = 0.07;
const ENEMY_SHOT_ENVELOPE: NoteEnvelope = {attackSeconds: 0.004, releaseSeconds: 0.03};

const BURST_SECONDS = 0.25;
const BURST_BOOM_START_HZ = 220;
const BURST_BOOM_END_HZ = 70;
const BURST_BOOM_GAIN = 0.7;
const BURST_BOOM_DECAY_SECONDS = 0.09;
const BURST_NOISE_SMOOTHING = 0.2;
const BURST_NOISE_GAIN = 1.6;
const BURST_NOISE_DECAY_SECONDS = 0.06;
const BURST_ENVELOPE: NoteEnvelope = {attackSeconds: 0.002, releaseSeconds: 0.04};

const BOSS_WARNING_NOTES_HZ: readonly number[] = [A2_HZ * OCTAVE_RATIO, A2_HZ * OCTAVE_RATIO, F2_HZ * OCTAVE_RATIO, E_FLAT_4_HZ / OCTAVE_RATIO];
const BOSS_WARNING_NOTE_SECONDS: readonly number[] = [0.16, 0.16, 0.3, 0.55];
const BOSS_WARNING_ENVELOPE: NoteEnvelope = {attackSeconds: 0.006, releaseSeconds: 0.09};

const BOSS_DEFEATED_SECONDS = 1.4;
const BOSS_DEFEATED_BOOM_START_HZ = 140;
const BOSS_DEFEATED_BOOM_END_HZ = 28;
const BOSS_DEFEATED_BOOM_GAIN = 1;
const BOSS_DEFEATED_BOOM_DECAY_SECONDS = 0.55;
const BOSS_DEFEATED_NOISE_SMOOTHING = 0.06;
const BOSS_DEFEATED_NOISE_GAIN = 3;
const BOSS_DEFEATED_NOISE_DECAY_SECONDS = 0.45;
const BOSS_DEFEATED_ENVELOPE: NoteEnvelope = {attackSeconds: 0.003, releaseSeconds: 0.3};

const UI_NAVIGATE_SECONDS = 0.05;
const UI_NAVIGATE_START_HZ = 1400;
const UI_NAVIGATE_END_HZ = 1100;
const UI_NAVIGATE_DECAY_SECONDS = 0.02;
const UI_NAVIGATE_ENVELOPE: NoteEnvelope = {attackSeconds: 0.002, releaseSeconds: 0.015};

const UI_CONFIRM_NOTES_HZ: readonly number[] = [E5_HZ, B5_HZ];
const UI_CONFIRM_NOTE_SECONDS: readonly number[] = [0.06, 0.11];
const UI_CONFIRM_ENVELOPE: NoteEnvelope = {attackSeconds: 0.003, releaseSeconds: 0.05};

const AUGMENT_OFFERED_NOTES_HZ: readonly number[] = [C5_HZ, E5_HZ, G5_HZ, C6_HZ, E6_HZ];
const AUGMENT_OFFERED_NOTE_SECONDS = 0.07;
const AUGMENT_OFFERED_ENVELOPE: NoteEnvelope = {attackSeconds: 0.004, releaseSeconds: 0.06};

const AUGMENT_PICKED_SWEEP_SECONDS = 0.22;
const AUGMENT_PICKED_SWEEP_START_HZ = 330;
const AUGMENT_PICKED_SWEEP_END_HZ = 1320;
const AUGMENT_PICKED_SWEEP_DECAY_SECONDS = 0.5;
const AUGMENT_PICKED_SWEEP_GAIN = 0.7;
const AUGMENT_PICKED_CHIME_SECONDS = 0.3;
const AUGMENT_PICKED_CHIME_HZ: readonly number[] = [G5_HZ, D6_HZ];
const AUGMENT_PICKED_CHIME_GAIN = 0.5;
const AUGMENT_PICKED_ENVELOPE: NoteEnvelope = {attackSeconds: 0.004, releaseSeconds: 0.12};

const REROLL_NOTES_HZ: readonly number[] = [G5_HZ, D5_HZ, A5_HZ, E5_HZ];
const REROLL_NOTE_SECONDS = 0.045;
const REROLL_ENVELOPE: NoteEnvelope = {attackSeconds: 0.002, releaseSeconds: 0.02};

const SKIP_SECONDS = 0.18;
const SKIP_START_HZ = 700;
const SKIP_END_HZ = 180;
const SKIP_DECAY_SECONDS = 0.09;
const SKIP_ENVELOPE: NoteEnvelope = {attackSeconds: 0.003, releaseSeconds: 0.04};

const UNLOCK_NOTES_HZ: readonly number[] = [C5_HZ, E5_HZ, G5_HZ, C6_HZ, G5_HZ, C6_HZ];
const UNLOCK_NOTE_SECONDS: readonly number[] = [0.1, 0.1, 0.1, 0.18, 0.1, 0.5];
const UNLOCK_ENVELOPE: NoteEnvelope = {attackSeconds: 0.005, releaseSeconds: 0.12};
const UNLOCK_OCTAVE_GAIN = 0.35;

const BOSS_INTRO_SECONDS = 1.4;
const BOSS_INTRO_LOW_HZ = 330;
const BOSS_INTRO_HIGH_HZ = 660;
const BOSS_INTRO_SWEEPS_PER_SECOND = 1.45;
const BOSS_INTRO_ENVELOPE: NoteEnvelope = {attackSeconds: 0.02, releaseSeconds: 0.35};
const SWEEP_SLOPE = 2;

const HEARTBEAT_SECONDS = 0.9;
const HEARTBEAT_BEAT_SECONDS = 0.16;
const HEARTBEAT_SECOND_BEAT_START_SECONDS = 0.24;
const HEARTBEAT_FIRST_BEAT_START_HZ = 75;
const HEARTBEAT_SECOND_BEAT_START_HZ = 65;
const HEARTBEAT_BEAT_END_HZ = 40;
const HEARTBEAT_FIRST_BEAT_GAIN = 1;
const HEARTBEAT_SECOND_BEAT_GAIN = 0.7;
const HEARTBEAT_DECAY_SECONDS = 0.05;
const HEARTBEAT_ENVELOPE: NoteEnvelope = {attackSeconds: 0.004, releaseSeconds: 0.03};

const NEW_HIGH_SCORE_NOTES_HZ: readonly number[] = [G5_HZ, C6_HZ, E6_HZ, G6_HZ, E6_HZ, G6_HZ];
const NEW_HIGH_SCORE_NOTE_SECONDS: readonly number[] = [0.08, 0.08, 0.08, 0.16, 0.08, 0.45];
const NEW_HIGH_SCORE_ENVELOPE: NoteEnvelope = {attackSeconds: 0.004, releaseSeconds: 0.1};

const WAVE_START_NOTES_HZ: readonly number[] = [C5_HZ, E5_HZ, G5_HZ];
const WAVE_START_NOTE_SECONDS = 0.13;
const WAVE_START_ENVELOPE: NoteEnvelope = {attackSeconds: 0.005, releaseSeconds: 0.05};

const GAME_OVER_NOTES_HZ: readonly number[] = [G4_HZ, E_FLAT_4_HZ, C4_HZ];
const GAME_OVER_NOTE_SECONDS: readonly number[] = [0.25, 0.25, 0.4];
const GAME_OVER_ENVELOPE: NoteEnvelope = {attackSeconds: 0.008, releaseSeconds: 0.12};

const BEATS_PER_MINUTE = 105;
const SECONDS_PER_MINUTE = 60;
const BEATS_PER_BAR = 4;
const EIGHTHS_PER_BEAT = 2;
const SIXTEENTHS_PER_BEAT = 4;
const SAMPLES_PER_BEAT = SAMPLE_RATE_HZ * SECONDS_PER_MINUTE / BEATS_PER_MINUTE;
const SAMPLES_PER_EIGHTH = SAMPLES_PER_BEAT / EIGHTHS_PER_BEAT;
const SAMPLES_PER_SIXTEENTH = SAMPLES_PER_BEAT / SIXTEENTHS_PER_BEAT;
const SAMPLES_PER_BAR = SAMPLES_PER_BEAT * BEATS_PER_BAR;
const BASS_GAIN = 1;
const BASS_ENVELOPE: NoteEnvelope = {attackSeconds: 0.004, releaseSeconds: 0.04};
const BASS_OCTAVE_EIGHTH = 1;
const ARPEGGIO_GAIN = 0.22;
const ARPEGGIO_ENVELOPE: NoteEnvelope = {attackSeconds: 0.003, releaseSeconds: 0.1};
const ARPEGGIO_CHORD_STEPS: readonly number[] = [0, 1, 2, 1];

interface MusicBar {
    readonly bassHz: number;
    readonly chordHz: readonly number[];
}

const MUSIC_BARS: readonly MusicBar[] = [
    {bassHz: A2_HZ, chordHz: [A4_HZ, C5_HZ, E5_HZ]},
    {bassHz: F2_HZ, chordHz: [F4_HZ, A4_HZ, C5_HZ]},
    {bassHz: C3_HZ, chordHz: [C5_HZ, E5_HZ, G5_HZ]},
    {bassHz: G2_HZ, chordHz: [G4_HZ, B4_HZ, D5_HZ]},
];

function sweptTone(samples: Float32Array, startHz: number, endHz: number, gain: number, decaySeconds: number, waveform: Waveform): void {
    let phaseCycles = 0;
    for (let i = 0; i < samples.length; i++) {
        samples[i] += gain * exponentialDecay(secondsAt(i), decaySeconds) * waveform(phaseCycles);
        phaseCycles += exponentialSweepHz(startHz, endHz, i / samples.length) / SAMPLE_RATE_HZ;
    }
}

function decayingNoise(samples: Float32Array, noise: SeededNoise, smoothing: number, gain: number, decaySeconds: number): void {
    const lowPass = new OnePoleLowPass(smoothing);
    for (let i = 0; i < samples.length; i++) samples[i] += gain * exponentialDecay(secondsAt(i), decaySeconds) * lowPass.filter(noise.next());
}

function shaped(samples: Float32Array, envelope: NoteEnvelope): Float32Array {
    const durationSeconds = secondsAt(samples.length);
    for (let i = 0; i < samples.length; i++) samples[i] *= attackReleaseGain(secondsAt(i), durationSeconds, envelope);
    return normalizeToPeak(samples);
}

function shootSamples(): Float32Array {
    const samples = new Float32Array(sampleCountOf(SHOOT_SECONDS));
    sweptTone(samples, SHOOT_START_HZ, SHOOT_END_HZ, FULL_GAIN, SHOOT_DECAY_SECONDS, triangleWave);
    return shaped(samples, SHOOT_ENVELOPE);
}

function hitSamples(noise: SeededNoise): Float32Array {
    const samples = new Float32Array(sampleCountOf(HIT_SECONDS));
    decayingNoise(samples, noise, HIT_NOISE_SMOOTHING, HIT_NOISE_GAIN, HIT_DECAY_SECONDS);
    sweptTone(samples, HIT_THUMP_START_HZ, HIT_THUMP_END_HZ, HIT_THUMP_GAIN, HIT_DECAY_SECONDS, sineWave);
    return shaped(samples, HIT_ENVELOPE);
}

function bombSamples(noise: SeededNoise): Float32Array {
    const samples = new Float32Array(sampleCountOf(BOMB_SECONDS));
    sweptTone(samples, BOMB_BOOM_START_HZ, BOMB_BOOM_END_HZ, BOMB_BOOM_GAIN, BOMB_BOOM_DECAY_SECONDS, sineWave);
    decayingNoise(samples, noise, BOMB_NOISE_SMOOTHING, BOMB_NOISE_GAIN, BOMB_NOISE_DECAY_SECONDS);
    return shaped(samples, BOMB_ENVELOPE);
}

function enemyShotSamples(): Float32Array {
    const samples = new Float32Array(sampleCountOf(ENEMY_SHOT_SECONDS));
    sweptTone(samples, ENEMY_SHOT_START_HZ, ENEMY_SHOT_END_HZ, FULL_GAIN, ENEMY_SHOT_DECAY_SECONDS, sineWave);
    return shaped(samples, ENEMY_SHOT_ENVELOPE);
}

function burstSamples(noise: SeededNoise): Float32Array {
    const samples = new Float32Array(sampleCountOf(BURST_SECONDS));
    sweptTone(samples, BURST_BOOM_START_HZ, BURST_BOOM_END_HZ, BURST_BOOM_GAIN, BURST_BOOM_DECAY_SECONDS, sineWave);
    decayingNoise(samples, noise, BURST_NOISE_SMOOTHING, BURST_NOISE_GAIN, BURST_NOISE_DECAY_SECONDS);
    return shaped(samples, BURST_ENVELOPE);
}

function bossDefeatedSamples(noise: SeededNoise): Float32Array {
    const samples = new Float32Array(sampleCountOf(BOSS_DEFEATED_SECONDS));
    sweptTone(samples, BOSS_DEFEATED_BOOM_START_HZ, BOSS_DEFEATED_BOOM_END_HZ, BOSS_DEFEATED_BOOM_GAIN, BOSS_DEFEATED_BOOM_DECAY_SECONDS, sineWave);
    decayingNoise(samples, noise, BOSS_DEFEATED_NOISE_SMOOTHING, BOSS_DEFEATED_NOISE_GAIN, BOSS_DEFEATED_NOISE_DECAY_SECONDS);
    return shaped(samples, BOSS_DEFEATED_ENVELOPE);
}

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

function phraseWithOctaveSamples(notesHz: readonly number[], noteSeconds: readonly number[], envelope: NoteEnvelope, octaveGain: number): Float32Array {
    const noteSamples = noteSeconds.map(sampleCountOf);
    const samples = new Float32Array(noteSamples.reduce((total, length) => total + length, 0));
    let start = 0;
    for (let note = 0; note < notesHz.length; note++) {
        addNote(samples, start, noteSamples[note], notesHz[note], FULL_GAIN, triangleWave, envelope);
        addNote(samples, start, noteSamples[note], notesHz[note] * OCTAVE_RATIO, octaveGain, sineWave, envelope);
        start += noteSamples[note];
    }
    return normalizeToPeak(samples);
}

function uiNavigateSamples(): Float32Array {
    const samples = new Float32Array(sampleCountOf(UI_NAVIGATE_SECONDS));
    sweptTone(samples, UI_NAVIGATE_START_HZ, UI_NAVIGATE_END_HZ, FULL_GAIN, UI_NAVIGATE_DECAY_SECONDS, triangleWave);
    return shaped(samples, UI_NAVIGATE_ENVELOPE);
}

function augmentPickedSamples(): Float32Array {
    const sweepLength = sampleCountOf(AUGMENT_PICKED_SWEEP_SECONDS), chimeLength = sampleCountOf(AUGMENT_PICKED_CHIME_SECONDS);
    const samples = new Float32Array(sweepLength + chimeLength);
    sweptTone(samples.subarray(0, sweepLength), AUGMENT_PICKED_SWEEP_START_HZ, AUGMENT_PICKED_SWEEP_END_HZ, AUGMENT_PICKED_SWEEP_GAIN, AUGMENT_PICKED_SWEEP_DECAY_SECONDS, triangleWave);
    for (const hz of AUGMENT_PICKED_CHIME_HZ) addNote(samples, sweepLength, chimeLength, hz, AUGMENT_PICKED_CHIME_GAIN, sineWave, AUGMENT_PICKED_ENVELOPE);
    return shaped(samples, AUGMENT_PICKED_ENVELOPE);
}

function skipSamples(): Float32Array {
    const samples = new Float32Array(sampleCountOf(SKIP_SECONDS));
    sweptTone(samples, SKIP_START_HZ, SKIP_END_HZ, FULL_GAIN, SKIP_DECAY_SECONDS, triangleWave);
    return shaped(samples, SKIP_ENVELOPE);
}

function bossIntroSamples(): Float32Array {
    const samples = new Float32Array(sampleCountOf(BOSS_INTRO_SECONDS));
    let phaseCycles = 0;
    for (let i = 0; i < samples.length; i++) {
        const sweep = secondsAt(i) * BOSS_INTRO_SWEEPS_PER_SECOND;
        const rise = FULL_GAIN - Math.abs(SWEEP_SLOPE * (sweep - Math.floor(sweep)) - FULL_GAIN);
        samples[i] = triangleWave(phaseCycles);
        phaseCycles += (BOSS_INTRO_LOW_HZ + (BOSS_INTRO_HIGH_HZ - BOSS_INTRO_LOW_HZ) * rise) / SAMPLE_RATE_HZ;
    }
    return shaped(samples, BOSS_INTRO_ENVELOPE);
}

function heartbeatSamples(): Float32Array {
    const samples = new Float32Array(sampleCountOf(HEARTBEAT_SECONDS));
    const beatLength = sampleCountOf(HEARTBEAT_BEAT_SECONDS), secondStart = sampleCountOf(HEARTBEAT_SECOND_BEAT_START_SECONDS);
    sweptTone(samples.subarray(0, beatLength), HEARTBEAT_FIRST_BEAT_START_HZ, HEARTBEAT_BEAT_END_HZ, HEARTBEAT_FIRST_BEAT_GAIN, HEARTBEAT_DECAY_SECONDS, sineWave);
    sweptTone(samples.subarray(secondStart, secondStart + beatLength), HEARTBEAT_SECOND_BEAT_START_HZ, HEARTBEAT_BEAT_END_HZ, HEARTBEAT_SECOND_BEAT_GAIN, HEARTBEAT_DECAY_SECONDS, sineWave);
    return shaped(samples, HEARTBEAT_ENVELOPE);
}

function musicSamples(): Float32Array {
    const samples = new Float32Array(SAMPLES_PER_BAR * MUSIC_BARS.length);
    for (let bar = 0; bar < MUSIC_BARS.length; bar++) {
        const {bassHz, chordHz} = MUSIC_BARS[bar], barStart = bar * SAMPLES_PER_BAR;
        for (let eighth = 0; eighth < BEATS_PER_BAR * EIGHTHS_PER_BEAT; eighth++) {
            const hz = eighth % EIGHTHS_PER_BEAT === BASS_OCTAVE_EIGHTH ? bassHz * OCTAVE_RATIO : bassHz;
            addNote(samples, barStart + eighth * SAMPLES_PER_EIGHTH, SAMPLES_PER_EIGHTH, hz, BASS_GAIN, triangleWave, BASS_ENVELOPE);
        }
        for (let sixteenth = 0; sixteenth < BEATS_PER_BAR * SIXTEENTHS_PER_BEAT; sixteenth++) {
            const hz = chordHz[ARPEGGIO_CHORD_STEPS[sixteenth % ARPEGGIO_CHORD_STEPS.length]];
            addNote(samples, barStart + sixteenth * SAMPLES_PER_SIXTEENTH, SAMPLES_PER_SIXTEENTH, hz, ARPEGGIO_GAIN, sineWave, ARPEGGIO_ENVELOPE);
        }
    }
    return normalizeToPeak(samples);
}

export function writeSwarmSounds(fs: typeof FileSystem): readonly string[] {
    const noise = new SeededNoise(NOISE_SEED);
    const sounds: readonly [string, Float32Array][] = [
        ["shoot.wav", shootSamples()],
        ["hit.wav", hitSamples(noise)],
        ["bomb.wav", bombSamples(noise)],
        ["waveStart.wav", phraseSamples(WAVE_START_NOTES_HZ, WAVE_START_NOTES_HZ.map(() => WAVE_START_NOTE_SECONDS), WAVE_START_ENVELOPE)],
        ["gameOver.wav", phraseSamples(GAME_OVER_NOTES_HZ, GAME_OVER_NOTE_SECONDS, GAME_OVER_ENVELOPE)],
        ["music.wav", musicSamples()],
        ["enemyShot.wav", enemyShotSamples()],
        ["burst.wav", burstSamples(noise)],
        ["bossWarning.wav", phraseSamples(BOSS_WARNING_NOTES_HZ, BOSS_WARNING_NOTE_SECONDS, BOSS_WARNING_ENVELOPE)],
        ["bossDefeated.wav", bossDefeatedSamples(noise)],
        ["uiNavigate.wav", uiNavigateSamples()],
        ["uiConfirm.wav", phraseSamples(UI_CONFIRM_NOTES_HZ, UI_CONFIRM_NOTE_SECONDS, UI_CONFIRM_ENVELOPE)],
        ["augmentOffered.wav", phraseSamples(AUGMENT_OFFERED_NOTES_HZ, AUGMENT_OFFERED_NOTES_HZ.map(() => AUGMENT_OFFERED_NOTE_SECONDS), AUGMENT_OFFERED_ENVELOPE)],
        ["augmentPicked.wav", augmentPickedSamples()],
        ["reroll.wav", phraseSamples(REROLL_NOTES_HZ, REROLL_NOTES_HZ.map(() => REROLL_NOTE_SECONDS), REROLL_ENVELOPE)],
        ["skip.wav", skipSamples()],
        ["unlock.wav", phraseWithOctaveSamples(UNLOCK_NOTES_HZ, UNLOCK_NOTE_SECONDS, UNLOCK_ENVELOPE, UNLOCK_OCTAVE_GAIN)],
        ["bossIntro.wav", bossIntroSamples()],
        ["heartbeat.wav", heartbeatSamples()],
        ["newHighScore.wav", phraseSamples(NEW_HIGH_SCORE_NOTES_HZ, NEW_HIGH_SCORE_NOTE_SECONDS, NEW_HIGH_SCORE_ENVELOPE)],
    ];
    return sounds.map(([file, samples]) => {
        const path = `${SOUNDS_DIRECTORY}/${file}`;
        writeSound(fs, path, samples);
        return path;
    });
}
