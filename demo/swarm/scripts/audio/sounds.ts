import {AudioSource, NO_AUDIO_VOICE} from "@jsengine/engine/audio";
import type {AudioVoice} from "@jsengine/engine/audio";
import type {World} from "@jsengine/engine/core";
import {EFFECT_PLAY_OPTIONS, playEffect, soundsOf} from "./soundPlayback";
import {playVariedEffect} from "./soundVariation";

export const MAX_HIT_SOUNDS_PER_FRAME = 1;
export const MAX_ENEMY_SHOT_SOUNDS_PER_FRAME = 1;

export function playShootSound(world: World): void {
    playVariedEffect(world, soundsOf(world).shoot);
}

export function playHitSounds(world: World, hits: number): void {
    const played = Math.min(hits, MAX_HIT_SOUNDS_PER_FRAME);
    for (let i = 0; i < played; i++) playVariedEffect(world, soundsOf(world).hit);
}

export function playBombSound(world: World): void {
    playEffect(world, soundsOf(world).bomb);
}

export function playWaveStartSound(world: World): void {
    playEffect(world, soundsOf(world).waveStart);
}

export function playGameOverSound(world: World): void {
    playEffect(world, soundsOf(world).gameOver);
}

export function playEnemyShotSounds(world: World, shots: number): void {
    const played = Math.min(shots, MAX_ENEMY_SHOT_SOUNDS_PER_FRAME);
    for (let i = 0; i < played; i++) playVariedEffect(world, soundsOf(world).enemyShot);
}

export function playBurstSound(world: World): void {
    playVariedEffect(world, soundsOf(world).burst);
}

export function playBossWarningSound(world: World): void {
    playEffect(world, soundsOf(world).bossWarning);
}

export function playBossDefeatedSound(world: World): void {
    playEffect(world, soundsOf(world).bossDefeated);
}

export function startHeartbeat(world: World, volume: number): AudioVoice {
    const clip = soundsOf(world).heartbeat;
    if (clip === undefined) return NO_AUDIO_VOICE;
    return AudioSource.playClip(world, clip, {...EFFECT_PLAY_OPTIONS, volume, loop: true});
}

export function stopHeartbeat(world: World, voice: AudioVoice): void {
    AudioSource.stopClip(world, voice);
}
