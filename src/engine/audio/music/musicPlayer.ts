import {Resource} from "../../core/resource";
import type {AudioClip} from "../audioClip";
import {FULL_VOLUME} from "../audioDefaults";

export const MUSIC_BUS_NAME = "music";
export const DEFAULT_MUSIC_FADE_MS = 1000;
export const DEFAULT_MUSIC_DUCK_FADE_MS = 250;

export class MusicPlayer extends Resource {
    public track: AudioClip | undefined = undefined;
    public volume = FULL_VOLUME;
    public fadeInMs = DEFAULT_MUSIC_FADE_MS;
    public fadeOutMs = DEFAULT_MUSIC_FADE_MS;
    public duckVolume = FULL_VOLUME;
    public duckFadeMs = DEFAULT_MUSIC_DUCK_FADE_MS;
    public bus = MUSIC_BUS_NAME;
}
