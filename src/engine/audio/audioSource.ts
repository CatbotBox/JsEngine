import {Component} from "../core/component";
import type {World} from "../core/world";
import {AssetPreloadPolicy} from "../scene/assetPreloadPolicy";
import type {AudioClip} from "./audioClip";
import {DEFAULT_MAX_DISTANCE_UNITS, DEFAULT_MIN_DISTANCE_UNITS, FULL_VOLUME, MASTER_BUS_NAME, NO_AUDIO_VOICE, NORMAL_PITCH} from "./audioDefaults";
import type {AudioVoice} from "./audioDefaults";
import {openAudioPlayback, UNKNOWN_BUS, unknownBusError} from "./audioPlayback";
import {AudioWhenNotLoaded} from "./audioWhenNotLoaded";

export const NO_AUDIO_REQUEST = 0;
export const PLAY_AUDIO_REQUEST = 1;
export const STOP_AUDIO_REQUEST = 2;

export type AudioSourceRequest = typeof NO_AUDIO_REQUEST | typeof PLAY_AUDIO_REQUEST | typeof STOP_AUDIO_REQUEST;

export interface AudioClipPlayOptions {
    readonly volume?: number;
    readonly pitch?: number;
    readonly loop?: boolean;
    readonly bus?: string;
    readonly whenNotLoaded?: AudioWhenNotLoaded;
}

const NO_PLAY_OPTIONS: AudioClipPlayOptions = {};
const PLAYS_ONCE = false;
const PLAY_CLIP_CALLER = "AudioSource.playClip";
const SET_CLIP_VOLUME_CALLER = "AudioSource.setClipVolume";
const SET_CLIP_PITCH_CALLER = "AudioSource.setClipPitch";
const STOP_CLIP_CALLER = "AudioSource.stopClip";
const IS_CLIP_PLAYING_CALLER = "AudioSource.isClipPlaying";
const LOAD_CLIP_CALLER = "AudioSource.loadClip";
const UNLOAD_CLIP_CALLER = "AudioSource.unloadClip";

export class AudioSource extends Component {
    public clip: AudioClip | undefined = undefined;
    public preload = AssetPreloadPolicy.AssetDefault;
    public whenNotLoaded = AudioWhenNotLoaded.StartWhenReady;
    public volume = FULL_VOLUME;
    public pitch = NORMAL_PITCH;
    public loop = false;
    public playOnEnable = true;
    public bus = MASTER_BUS_NAME;
    public spatial = false;
    public minDistanceUnits = DEFAULT_MIN_DISTANCE_UNITS;
    public maxDistanceUnits = DEFAULT_MAX_DISTANCE_UNITS;
    private request: AudioSourceRequest = NO_AUDIO_REQUEST;

    public static playClip(world: World, clip: AudioClip, options: AudioClipPlayOptions = NO_PLAY_OPTIONS): AudioVoice {
        const playback = openAudioPlayback(world, PLAY_CLIP_CALLER);
        const busName = options.bus ?? MASTER_BUS_NAME;
        const bus = playback.busIndexOf(busName);
        if (bus === UNKNOWN_BUS) throw unknownBusError(PLAY_CLIP_CALLER, busName);
        return playback.playFlatVoice(clip, options.whenNotLoaded ?? AudioWhenNotLoaded.StartWhenReady, bus, options.volume ?? FULL_VOLUME, options.pitch ?? NORMAL_PITCH,
            options.loop ?? PLAYS_ONCE);
    }

    public static setClipVolume(world: World, voice: AudioVoice, volume: number): void {
        const playback = openAudioPlayback(world, SET_CLIP_VOLUME_CALLER);
        if (voice !== NO_AUDIO_VOICE) playback.recordVoiceGain(voice, volume);
    }

    public static setClipPitch(world: World, voice: AudioVoice, pitch: number): void {
        const playback = openAudioPlayback(world, SET_CLIP_PITCH_CALLER);
        if (voice !== NO_AUDIO_VOICE) playback.recordVoiceRate(voice, pitch);
    }

    public static stopClip(world: World, voice: AudioVoice): void {
        const playback = openAudioPlayback(world, STOP_CLIP_CALLER);
        if (voice !== NO_AUDIO_VOICE) playback.recordStop(voice);
    }

    public static isClipPlaying(world: World, voice: AudioVoice): boolean {
        return openAudioPlayback(world, IS_CLIP_PLAYING_CALLER).isSounding(voice);
    }

    public static loadClip(world: World, clip: AudioClip): void {
        openAudioPlayback(world, LOAD_CLIP_CALLER).loadClip(clip);
    }

    public static unloadClip(world: World, clip: AudioClip): void {
        openAudioPlayback(world, UNLOAD_CLIP_CALLER).unloadClip(clip);
    }

    public get pendingRequest(): AudioSourceRequest {
        return this.request;
    }

    public play(): void {
        this.request = PLAY_AUDIO_REQUEST;
    }

    public stop(): void {
        this.request = STOP_AUDIO_REQUEST;
    }

    public clearRequest(): void {
        this.request = NO_AUDIO_REQUEST;
    }
}
