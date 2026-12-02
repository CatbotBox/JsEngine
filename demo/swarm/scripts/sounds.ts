import {AudioSource, AudioWhenNotLoaded} from "@jsengine/engine/audio";
import type {AudioClip, AudioClipPlayOptions} from "@jsengine/engine/audio";
import type {World} from "@jsengine/engine/core";
import {SwarmConfig} from "../generated/config";
import type {SoundConfig} from "../generated/config";

export const MAX_HIT_SOUNDS_PER_FRAME = 1;
export const MAX_ENEMY_SHOT_SOUNDS_PER_FRAME = 1;

const EFFECTS_BUS = "sfx";
const EFFECT_PLAY_OPTIONS: AudioClipPlayOptions = {bus: EFFECTS_BUS, whenNotLoaded: AudioWhenNotLoaded.Skip};

function soundsOf(world: World): SoundConfig {
    return world.resources.get(SwarmConfig).sounds;
}

function playEffect(world: World, clip: AudioClip | undefined): void {
    if (clip !== undefined) AudioSource.playClip(world, clip, EFFECT_PLAY_OPTIONS);
}

export function playShootSound(world: World): void {
    playEffect(world, soundsOf(world).shoot);
}

export function playHitSounds(world: World, hits: number): void {
    const played = Math.min(hits, MAX_HIT_SOUNDS_PER_FRAME);
    for (let i = 0; i < played; i++) playEffect(world, soundsOf(world).hit);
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
    for (let i = 0; i < played; i++) playEffect(world, soundsOf(world).enemyShot);
}

export function playBurstSound(world: World): void {
    playEffect(world, soundsOf(world).burst);
}

export function playBossWarningSound(world: World): void {
    playEffect(world, soundsOf(world).bossWarning);
}

export function playBossDefeatedSound(world: World): void {
    playEffect(world, soundsOf(world).bossDefeated);
}
