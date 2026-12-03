import {AudioSource, AudioWhenNotLoaded, NO_AUDIO_VOICE} from "@jsengine/engine/audio";
import type {AudioClip, AudioClipPlayOptions, AudioVoice} from "@jsengine/engine/audio";
import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {SwarmConfig} from "../../generated/config";
import type {SoundConfig} from "../../generated/config";

export const MAX_HIT_SOUNDS_PER_FRAME = 1;
export const MAX_ENEMY_SHOT_SOUNDS_PER_FRAME = 1;

const EFFECTS_BUS = "sfx";
const EFFECT_PLAY_OPTIONS: AudioClipPlayOptions = {bus: EFFECTS_BUS, whenNotLoaded: AudioWhenNotLoaded.Skip};
const NO_TICK = -1;

export class CuesPlayedThisTick extends Resource {
    public tick = NO_TICK;
    public readonly clips = new Set<AudioClip>();
}

function soundsOf(world: World): SoundConfig {
    return world.resources.get(SwarmConfig).sounds;
}

function playEffect(world: World, clip: AudioClip | undefined): void {
    if (clip !== undefined) AudioSource.playClip(world, clip, EFFECT_PLAY_OPTIONS);
}

function playCueOncePerTick(world: World, clip: AudioClip | undefined): void {
    if (clip === undefined) return;
    const played = world.resources.getOrCreate(CuesPlayedThisTick), tick = world.time.tickCount;
    if (played.tick !== tick) {
        played.tick = tick;
        played.clips.clear();
    }
    if (played.clips.has(clip)) return;
    played.clips.add(clip);
    AudioSource.playClip(world, clip, EFFECT_PLAY_OPTIONS);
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

export function playUiNavigateSound(world: World): void {
    playCueOncePerTick(world, soundsOf(world).uiNavigate);
}

export function playUiConfirmSound(world: World): void {
    playCueOncePerTick(world, soundsOf(world).uiConfirm);
}

export function playAugmentOfferedSound(world: World): void {
    playCueOncePerTick(world, soundsOf(world).augmentOffered);
}

export function playAugmentPickedSound(world: World): void {
    playCueOncePerTick(world, soundsOf(world).augmentPicked);
}

export function playRerollSound(world: World): void {
    playCueOncePerTick(world, soundsOf(world).reroll);
}

export function playSkipSound(world: World): void {
    playCueOncePerTick(world, soundsOf(world).skip);
}

export function playUnlockSound(world: World): void {
    playCueOncePerTick(world, soundsOf(world).unlock);
}

export function playBossIntroSound(world: World): void {
    playCueOncePerTick(world, soundsOf(world).bossIntro);
}

export function playNewHighScoreSound(world: World): void {
    playCueOncePerTick(world, soundsOf(world).newHighScore);
}

export function startHeartbeat(world: World, volume: number): AudioVoice {
    const clip = soundsOf(world).heartbeat;
    if (clip === undefined) return NO_AUDIO_VOICE;
    return AudioSource.playClip(world, clip, {...EFFECT_PLAY_OPTIONS, volume, loop: true});
}

export function stopHeartbeat(world: World, voice: AudioVoice): void {
    AudioSource.stopClip(world, voice);
}
