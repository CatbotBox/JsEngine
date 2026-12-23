import type {AudioClip} from "../../audio/audioClip";
import type {AudioVoice} from "../../audio/audioDefaults";
import {AudioSource} from "../../audio/audioSource";
import {Resource} from "../../core";
import type {World} from "../../core";
import {HostCommands} from "../../hostCommands/hostCommands";

export type AudioPreviewState = "unavailable" | "idle" | "loading" | "playing" | "failed";

export interface AudioPreviewSettings {
    readonly volume: number;
    readonly bus: string;
}

interface PlayingPreview {
    readonly clip: AudioClip;
    readonly voice: AudioVoice;
}

export function isPreviewSounding(state: AudioPreviewState): boolean {
    return state === "loading" || state === "playing";
}

export class UiAudioPreviews extends Resource {
    private playing: PlayingPreview | undefined = undefined;

    public get playingClipOrNone(): AudioClip | undefined {
        return this.playing?.clip;
    }

    public stateOf(world: World, clip: AudioClip): AudioPreviewState {
        if (world.resources.tryGet(HostCommands)?.player === undefined) return "unavailable";
        if (clip.problem !== undefined) return "failed";
        if (this.playing?.clip !== clip || !AudioSource.isClipPlaying(world, this.playing.voice)) return "idle";
        return clip.durationSeconds === undefined ? "loading" : "playing";
    }

    public toggle(world: World, clip: AudioClip, {volume, bus}: AudioPreviewSettings): void {
        const sounding = isPreviewSounding(this.stateOf(world, clip));
        this.stop(world);
        if (sounding) return;
        if (clip.problem !== undefined) AudioSource.unloadClip(world, clip);
        this.playing = {clip, voice: AudioSource.playClip(world, clip, {volume, bus})};
    }

    public stop(world: World): void {
        const playing = this.playing;
        if (playing === undefined) return;
        this.playing = undefined;
        if (AudioSource.isClipPlaying(world, playing.voice)) AudioSource.stopClip(world, playing.voice);
    }
}
