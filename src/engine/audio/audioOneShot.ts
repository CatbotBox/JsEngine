import {Component} from "../core/component";
import type {World} from "../core/world";
import type {ReadonlyVec3} from "../math/types/vec";
import {asFloat32Array} from "../math/types/vec";
import {AssetPreloadPolicy} from "../scene/assetPreloadPolicy";
import type {AudioClip} from "./audioClip";
import {DEFAULT_MAX_DISTANCE_UNITS, DEFAULT_MIN_DISTANCE_UNITS, FULL_VOLUME, MASTER_BUS_NAME, NORMAL_PITCH} from "./audioDefaults";
import {openAudioPlayback, UNKNOWN_BUS, unknownBusError} from "./audioPlayback";
import {AudioWhenNotLoaded} from "./audioWhenNotLoaded";

export interface AudioOneShotOptions {
    readonly volume?: number;
    readonly pitch?: number;
    readonly bus?: string;
    readonly position?: ReadonlyVec3;
    readonly minDistanceUnits?: number;
    readonly maxDistanceUnits?: number;
    readonly whenNotLoaded?: AudioWhenNotLoaded;
}

const NO_OPTIONS: AudioOneShotOptions = {};
const X = 0;
const Y = 1;
const Z = 2;
const ONE_SHOT_LOOPS = false;
const PLAY_CALLER = "AudioOneShot.play";

export function playOneShot(world: World, clip: AudioClip, volumeScale: number, pitchScale: number, options: AudioOneShotOptions = NO_OPTIONS): void {
    const playback = openAudioPlayback(world, PLAY_CALLER);
    const busName = options.bus ?? MASTER_BUS_NAME;
    const bus = playback.busIndexOf(busName);
    if (bus === UNKNOWN_BUS) throw unknownBusError("A one-shot", busName);
    const volume = (options.volume ?? FULL_VOLUME) * volumeScale, position = options.position;
    if (position === undefined) {
        playback.computeFlatVoice(volume);
    } else {
        const xyz = asFloat32Array(position);
        playback.computeSpatialVoice(volume, xyz[X], xyz[Y], xyz[Z], options.minDistanceUnits ?? DEFAULT_MIN_DISTANCE_UNITS, options.maxDistanceUnits ?? DEFAULT_MAX_DISTANCE_UNITS);
    }
    playback.playVoice(clip, options.whenNotLoaded ?? AudioWhenNotLoaded.StartWhenReady, bus, playback.voiceGain, playback.voicePan, (options.pitch ?? NORMAL_PITCH) * pitchScale, ONE_SHOT_LOOPS);
}

export class AudioOneShot extends Component {
    public clip: AudioClip | undefined = undefined;
    public preload = AssetPreloadPolicy.AssetDefault;
    public whenNotLoaded = AudioWhenNotLoaded.StartWhenReady;
    public volume = FULL_VOLUME;
    public pitch = NORMAL_PITCH;
    public bus = MASTER_BUS_NAME;
    public spatial = false;
    public minDistanceUnits = DEFAULT_MIN_DISTANCE_UNITS;
    public maxDistanceUnits = DEFAULT_MAX_DISTANCE_UNITS;

    public static play(world: World, clip: AudioClip, options?: AudioOneShotOptions): void {
        playOneShot(world, clip, FULL_VOLUME, NORMAL_PITCH, options);
    }
}
