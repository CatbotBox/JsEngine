import type * as FileSystem from "fs";
import {FULL_GAIN, normalizeToPeak, sampleCountOf, secondsAt, sineWave, triangleWave, TWO_PI, writeSound} from "../audio/soundSynth";
import type {NoteEnvelope} from "../audio/soundSynth";
import {decayingNoise, phraseSamples, shaped, sweptTone} from "../audio/soundShapes";
import {SeededNoise} from "../audio/synthNoise";

const SOUNDS_DIRECTORY = "demo/tanks/sounds";
const NOISE_SEED = 20261209;

const G3_HZ = 196.0;
const C4_HZ = 261.63;
const E_FLAT_4_HZ = 311.13;
const G4_HZ = 392.0;
const C5_HZ = 523.25;
const E5_HZ = 659.25;
const G5_HZ = 783.99;
const C6_HZ = 1046.5;
const E6_HZ = 1318.51;
const G6_HZ = 1567.98;
const C7_HZ = 2093.0;

const FIRE_SECONDS = 0.2;
const FIRE_BOOM_START_HZ = 160;
const FIRE_BOOM_END_HZ = 55;
const FIRE_BOOM_GAIN = 1;
const FIRE_BOOM_DECAY_SECONDS = 0.06;
const FIRE_NOISE_SMOOTHING = 0.3;
const FIRE_NOISE_GAIN = 1.4;
const FIRE_NOISE_DECAY_SECONDS = 0.03;
const FIRE_ENVELOPE: NoteEnvelope = {attackSeconds: 0.002, releaseSeconds: 0.05};

const BOUNCE_SECONDS = 0.09;
const BOUNCE_START_HZ = 1900;
const BOUNCE_END_HZ = 1300;
const BOUNCE_DECAY_SECONDS = 0.03;
const BOUNCE_NOISE_SMOOTHING = 0.6;
const BOUNCE_NOISE_GAIN = 0.4;
const BOUNCE_NOISE_DECAY_SECONDS = 0.008;
const BOUNCE_ENVELOPE: NoteEnvelope = {attackSeconds: 0.001, releaseSeconds: 0.02};

const CRATE_HIT_SECONDS = 0.1;
const CRATE_HIT_KNOCK_START_HZ = 240;
const CRATE_HIT_KNOCK_END_HZ = 150;
const CRATE_HIT_KNOCK_GAIN = 1;
const CRATE_HIT_DECAY_SECONDS = 0.025;
const CRATE_HIT_NOISE_SMOOTHING = 0.25;
const CRATE_HIT_NOISE_GAIN = 0.8;
const CRATE_HIT_ENVELOPE: NoteEnvelope = {attackSeconds: 0.001, releaseSeconds: 0.02};

const CRATE_BREAK_SECONDS = 0.32;
const CRATE_BREAK_BOOM_START_HZ = 190;
const CRATE_BREAK_BOOM_END_HZ = 70;
const CRATE_BREAK_BOOM_GAIN = 0.6;
const CRATE_BREAK_BOOM_DECAY_SECONDS = 0.07;
const CRATE_BREAK_NOISE_SMOOTHING = 0.35;
const CRATE_BREAK_NOISE_GAIN = 1.6;
const CRATE_BREAK_NOISE_DECAY_SECONDS = 0.09;
const CRATE_BREAK_ENVELOPE: NoteEnvelope = {attackSeconds: 0.002, releaseSeconds: 0.08};

const EXPLOSION_SECONDS = 0.65;
const EXPLOSION_BOOM_START_HZ = 120;
const EXPLOSION_BOOM_END_HZ = 32;
const EXPLOSION_BOOM_GAIN = 1;
const EXPLOSION_BOOM_DECAY_SECONDS = 0.25;
const EXPLOSION_NOISE_SMOOTHING = 0.1;
const EXPLOSION_NOISE_GAIN = 2.6;
const EXPLOSION_NOISE_DECAY_SECONDS = 0.18;
const EXPLOSION_ENVELOPE: NoteEnvelope = {attackSeconds: 0.002, releaseSeconds: 0.1};

const RESPAWN_SECONDS = 0.3;
const RESPAWN_START_HZ = 330;
const RESPAWN_END_HZ = 990;
const RESPAWN_DECAY_SECONDS = 0.4;
const RESPAWN_ENVELOPE: NoteEnvelope = {attackSeconds: 0.01, releaseSeconds: 0.08};

const ROUND_WON_NOTES_HZ: readonly number[] = [C5_HZ, E5_HZ, G5_HZ, C6_HZ];
const ROUND_WON_NOTE_SECONDS: readonly number[] = [0.1, 0.1, 0.1, 0.35];
const ROUND_WON_ENVELOPE: NoteEnvelope = {attackSeconds: 0.004, releaseSeconds: 0.08};

const ROUND_LOST_NOTES_HZ: readonly number[] = [G4_HZ, E_FLAT_4_HZ, C4_HZ];
const ROUND_LOST_NOTE_SECONDS: readonly number[] = [0.15, 0.15, 0.35];
const ROUND_LOST_ENVELOPE: NoteEnvelope = {attackSeconds: 0.008, releaseSeconds: 0.1};

const NEW_RECORD_NOTES_HZ: readonly number[] = [G5_HZ, C6_HZ, E6_HZ, G6_HZ, E6_HZ, G6_HZ];
const NEW_RECORD_NOTE_SECONDS: readonly number[] = [0.07, 0.07, 0.07, 0.12, 0.07, 0.3];
const NEW_RECORD_ENVELOPE: NoteEnvelope = {attackSeconds: 0.003, releaseSeconds: 0.05};

const POWER_UP_PICKUP_NOTES_HZ: readonly number[] = [C6_HZ, E6_HZ, G6_HZ, C7_HZ];
const POWER_UP_PICKUP_NOTE_SECONDS: readonly number[] = [0.045, 0.045, 0.045, 0.14];
const POWER_UP_PICKUP_ENVELOPE: NoteEnvelope = {attackSeconds: 0.002, releaseSeconds: 0.03};

const POWER_UP_EXPIRE_NOTES_HZ: readonly number[] = [G5_HZ, E5_HZ, C5_HZ];
const POWER_UP_EXPIRE_NOTE_SECONDS: readonly number[] = [0.07, 0.07, 0.18];
const POWER_UP_EXPIRE_ENVELOPE: NoteEnvelope = {attackSeconds: 0.004, releaseSeconds: 0.06};

const HEAVY_FIRE_SECONDS = 0.34;
const HEAVY_FIRE_BOOM_START_HZ = 110;
const HEAVY_FIRE_BOOM_END_HZ = 36;
const HEAVY_FIRE_BOOM_GAIN = 1;
const HEAVY_FIRE_BOOM_DECAY_SECONDS = 0.11;
const HEAVY_FIRE_NOISE_SMOOTHING = 0.2;
const HEAVY_FIRE_NOISE_GAIN = 1.8;
const HEAVY_FIRE_NOISE_DECAY_SECONDS = 0.05;
const HEAVY_FIRE_ENVELOPE: NoteEnvelope = {attackSeconds: 0.002, releaseSeconds: 0.09};

const ARMOR_HIT_SECONDS = 0.18;
const ARMOR_HIT_RING_START_HZ = 1400;
const ARMOR_HIT_RING_END_HZ = 900;
const ARMOR_HIT_RING_GAIN = 0.8;
const ARMOR_HIT_RING_DECAY_SECONDS = 0.06;
const ARMOR_HIT_BODY_START_HZ = 620;
const ARMOR_HIT_BODY_END_HZ = 470;
const ARMOR_HIT_BODY_GAIN = 0.6;
const ARMOR_HIT_BODY_DECAY_SECONDS = 0.04;
const ARMOR_HIT_NOISE_SMOOTHING = 0.5;
const ARMOR_HIT_NOISE_GAIN = 0.7;
const ARMOR_HIT_NOISE_DECAY_SECONDS = 0.012;
const ARMOR_HIT_ENVELOPE: NoteEnvelope = {attackSeconds: 0.001, releaseSeconds: 0.05};

const ENGINE_SECONDS = 0.5;
const ENGINE_FUNDAMENTAL_HZ = 48;
const ENGINE_OVERTONE_RATIO = 2;
const ENGINE_OVERTONE_GAIN = 0.5;
const ENGINE_THROB_HZ = 12;
const ENGINE_THROB_DEPTH = 0.35;
const HALF = 0.5;

const MENU_MOVE_SECONDS = 0.035;
const MENU_MOVE_START_HZ = 900;
const MENU_MOVE_END_HZ = 700;
const MENU_MOVE_DECAY_SECONDS = 0.012;
const MENU_MOVE_ENVELOPE: NoteEnvelope = {attackSeconds: 0.001, releaseSeconds: 0.01};

const MENU_CONFIRM_NOTES_HZ: readonly number[] = [C5_HZ, G5_HZ];
const MENU_CONFIRM_NOTE_SECONDS: readonly number[] = [0.045, 0.08];
const MENU_CONFIRM_ENVELOPE: NoteEnvelope = {attackSeconds: 0.002, releaseSeconds: 0.05};

const MENU_BACK_NOTES_HZ: readonly number[] = [G4_HZ, C4_HZ];
const MENU_BACK_NOTE_SECONDS: readonly number[] = [0.045, 0.08];
const MENU_BACK_ENVELOPE: NoteEnvelope = {attackSeconds: 0.002, releaseSeconds: 0.05};

const MENU_DENIED_NOTES_HZ: readonly number[] = [G3_HZ, G3_HZ];
const MENU_DENIED_NOTE_SECONDS: readonly number[] = [0.06, 0.09];
const MENU_DENIED_ENVELOPE: NoteEnvelope = {attackSeconds: 0.002, releaseSeconds: 0.04};

function fireSamples(noise: SeededNoise): Float32Array {
    const samples = new Float32Array(sampleCountOf(FIRE_SECONDS));
    sweptTone(samples, FIRE_BOOM_START_HZ, FIRE_BOOM_END_HZ, FIRE_BOOM_GAIN, FIRE_BOOM_DECAY_SECONDS, sineWave);
    decayingNoise(samples, noise, FIRE_NOISE_SMOOTHING, FIRE_NOISE_GAIN, FIRE_NOISE_DECAY_SECONDS);
    return shaped(samples, FIRE_ENVELOPE);
}

function bounceSamples(noise: SeededNoise): Float32Array {
    const samples = new Float32Array(sampleCountOf(BOUNCE_SECONDS));
    sweptTone(samples, BOUNCE_START_HZ, BOUNCE_END_HZ, FULL_GAIN, BOUNCE_DECAY_SECONDS, triangleWave);
    decayingNoise(samples, noise, BOUNCE_NOISE_SMOOTHING, BOUNCE_NOISE_GAIN, BOUNCE_NOISE_DECAY_SECONDS);
    return shaped(samples, BOUNCE_ENVELOPE);
}

function crateHitSamples(noise: SeededNoise): Float32Array {
    const samples = new Float32Array(sampleCountOf(CRATE_HIT_SECONDS));
    sweptTone(samples, CRATE_HIT_KNOCK_START_HZ, CRATE_HIT_KNOCK_END_HZ, CRATE_HIT_KNOCK_GAIN, CRATE_HIT_DECAY_SECONDS, triangleWave);
    decayingNoise(samples, noise, CRATE_HIT_NOISE_SMOOTHING, CRATE_HIT_NOISE_GAIN, CRATE_HIT_DECAY_SECONDS);
    return shaped(samples, CRATE_HIT_ENVELOPE);
}

function crateBreakSamples(noise: SeededNoise): Float32Array {
    const samples = new Float32Array(sampleCountOf(CRATE_BREAK_SECONDS));
    sweptTone(samples, CRATE_BREAK_BOOM_START_HZ, CRATE_BREAK_BOOM_END_HZ, CRATE_BREAK_BOOM_GAIN, CRATE_BREAK_BOOM_DECAY_SECONDS, sineWave);
    decayingNoise(samples, noise, CRATE_BREAK_NOISE_SMOOTHING, CRATE_BREAK_NOISE_GAIN, CRATE_BREAK_NOISE_DECAY_SECONDS);
    return shaped(samples, CRATE_BREAK_ENVELOPE);
}

function explosionSamples(noise: SeededNoise): Float32Array {
    const samples = new Float32Array(sampleCountOf(EXPLOSION_SECONDS));
    sweptTone(samples, EXPLOSION_BOOM_START_HZ, EXPLOSION_BOOM_END_HZ, EXPLOSION_BOOM_GAIN, EXPLOSION_BOOM_DECAY_SECONDS, sineWave);
    decayingNoise(samples, noise, EXPLOSION_NOISE_SMOOTHING, EXPLOSION_NOISE_GAIN, EXPLOSION_NOISE_DECAY_SECONDS);
    return shaped(samples, EXPLOSION_ENVELOPE);
}

function respawnSamples(): Float32Array {
    const samples = new Float32Array(sampleCountOf(RESPAWN_SECONDS));
    sweptTone(samples, RESPAWN_START_HZ, RESPAWN_END_HZ, FULL_GAIN, RESPAWN_DECAY_SECONDS, triangleWave);
    return shaped(samples, RESPAWN_ENVELOPE);
}

function heavyFireSamples(noise: SeededNoise): Float32Array {
    const samples = new Float32Array(sampleCountOf(HEAVY_FIRE_SECONDS));
    sweptTone(samples, HEAVY_FIRE_BOOM_START_HZ, HEAVY_FIRE_BOOM_END_HZ, HEAVY_FIRE_BOOM_GAIN, HEAVY_FIRE_BOOM_DECAY_SECONDS, sineWave);
    decayingNoise(samples, noise, HEAVY_FIRE_NOISE_SMOOTHING, HEAVY_FIRE_NOISE_GAIN, HEAVY_FIRE_NOISE_DECAY_SECONDS);
    return shaped(samples, HEAVY_FIRE_ENVELOPE);
}

function armorHitSamples(noise: SeededNoise): Float32Array {
    const samples = new Float32Array(sampleCountOf(ARMOR_HIT_SECONDS));
    sweptTone(samples, ARMOR_HIT_RING_START_HZ, ARMOR_HIT_RING_END_HZ, ARMOR_HIT_RING_GAIN, ARMOR_HIT_RING_DECAY_SECONDS, triangleWave);
    sweptTone(samples, ARMOR_HIT_BODY_START_HZ, ARMOR_HIT_BODY_END_HZ, ARMOR_HIT_BODY_GAIN, ARMOR_HIT_BODY_DECAY_SECONDS, sineWave);
    decayingNoise(samples, noise, ARMOR_HIT_NOISE_SMOOTHING, ARMOR_HIT_NOISE_GAIN, ARMOR_HIT_NOISE_DECAY_SECONDS);
    return shaped(samples, ARMOR_HIT_ENVELOPE);
}

function engineLoopSamples(): Float32Array {
    const samples = new Float32Array(sampleCountOf(ENGINE_SECONDS));
    for (let i = 0; i < samples.length; i++) {
        const seconds = secondsAt(i);
        const throb = FULL_GAIN - ENGINE_THROB_DEPTH * (FULL_GAIN + Math.sin(TWO_PI * ENGINE_THROB_HZ * seconds)) * HALF;
        samples[i] = throb * (triangleWave(ENGINE_FUNDAMENTAL_HZ * seconds) + ENGINE_OVERTONE_GAIN * sineWave(ENGINE_FUNDAMENTAL_HZ * ENGINE_OVERTONE_RATIO * seconds));
    }
    return normalizeToPeak(samples);
}

function menuMoveSamples(): Float32Array {
    const samples = new Float32Array(sampleCountOf(MENU_MOVE_SECONDS));
    sweptTone(samples, MENU_MOVE_START_HZ, MENU_MOVE_END_HZ, FULL_GAIN, MENU_MOVE_DECAY_SECONDS, triangleWave);
    return shaped(samples, MENU_MOVE_ENVELOPE);
}

export function writeTanksSounds(fs: typeof FileSystem): readonly string[] {
    const noise = new SeededNoise(NOISE_SEED);
    const sounds: readonly [string, Float32Array][] = [
        ["fire.wav", fireSamples(noise)],
        ["shellBounce.wav", bounceSamples(noise)],
        ["crateHit.wav", crateHitSamples(noise)],
        ["crateBreak.wav", crateBreakSamples(noise)],
        ["tankExplosion.wav", explosionSamples(noise)],
        ["respawn.wav", respawnSamples()],
        ["roundWon.wav", phraseSamples(ROUND_WON_NOTES_HZ, ROUND_WON_NOTE_SECONDS, ROUND_WON_ENVELOPE)],
        ["roundLost.wav", phraseSamples(ROUND_LOST_NOTES_HZ, ROUND_LOST_NOTE_SECONDS, ROUND_LOST_ENVELOPE)],
        ["newRecord.wav", phraseSamples(NEW_RECORD_NOTES_HZ, NEW_RECORD_NOTE_SECONDS, NEW_RECORD_ENVELOPE)],
        ["engine.wav", engineLoopSamples()],
        ["powerUpPickup.wav", phraseSamples(POWER_UP_PICKUP_NOTES_HZ, POWER_UP_PICKUP_NOTE_SECONDS, POWER_UP_PICKUP_ENVELOPE)],
        ["powerUpExpire.wav", phraseSamples(POWER_UP_EXPIRE_NOTES_HZ, POWER_UP_EXPIRE_NOTE_SECONDS, POWER_UP_EXPIRE_ENVELOPE)],
        ["heavyFire.wav", heavyFireSamples(noise)],
        ["armorHit.wav", armorHitSamples(noise)],
        ["menuMove.wav", menuMoveSamples()],
        ["menuConfirm.wav", phraseSamples(MENU_CONFIRM_NOTES_HZ, MENU_CONFIRM_NOTE_SECONDS, MENU_CONFIRM_ENVELOPE)],
        ["menuBack.wav", phraseSamples(MENU_BACK_NOTES_HZ, MENU_BACK_NOTE_SECONDS, MENU_BACK_ENVELOPE)],
        ["menuDenied.wav", phraseSamples(MENU_DENIED_NOTES_HZ, MENU_DENIED_NOTE_SECONDS, MENU_DENIED_ENVELOPE)],
    ];
    return sounds.map(([file, samples]) => {
        const path = `${SOUNDS_DIRECTORY}/${file}`;
        writeSound(fs, path, samples);
        return path;
    });
}
