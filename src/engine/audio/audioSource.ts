import {Component} from "../core/component";
import type {AudioClip} from "./audioClip";
import {DEFAULT_MAX_DISTANCE_UNITS, DEFAULT_MIN_DISTANCE_UNITS, FULL_VOLUME, MASTER_BUS_NAME, NORMAL_PITCH} from "./audioDefaults";

export const NO_AUDIO_REQUEST = 0;
export const PLAY_AUDIO_REQUEST = 1;
export const STOP_AUDIO_REQUEST = 2;

export type AudioSourceRequest = typeof NO_AUDIO_REQUEST | typeof PLAY_AUDIO_REQUEST | typeof STOP_AUDIO_REQUEST;

export class AudioSource extends Component {
    public clip: AudioClip | undefined = undefined;
    public volume = FULL_VOLUME;
    public pitch = NORMAL_PITCH;
    public loop = false;
    public playOnEnable = true;
    public bus = MASTER_BUS_NAME;
    public spatial = false;
    public minDistanceUnits = DEFAULT_MIN_DISTANCE_UNITS;
    public maxDistanceUnits = DEFAULT_MAX_DISTANCE_UNITS;
    private request: AudioSourceRequest = NO_AUDIO_REQUEST;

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
