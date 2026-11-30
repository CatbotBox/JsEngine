import {Component} from "../core/component";
import type {World} from "../core/world";
import type {ReadonlyVec3} from "../math/types/vec";
import {asFloat32Array} from "../math/types/vec";
import type {AudioClip} from "./audioClip";
import {DEFAULT_MAX_DISTANCE_UNITS, DEFAULT_MIN_DISTANCE_UNITS, FULL_VOLUME, MASTER_BUS_NAME, NORMAL_PITCH} from "./audioDefaults";
import {AudioPlayback, UNKNOWN_BUS} from "./audioPlayback";

export interface AudioOneShotOptions {
    readonly volume?: number;
    readonly pitch?: number;
    readonly bus?: string;
    readonly position?: ReadonlyVec3;
    readonly minDistanceUnits?: number;
    readonly maxDistanceUnits?: number;
}

const NO_OPTIONS: AudioOneShotOptions = {};
const X = 0;
const Y = 1;
const Z = 2;
const ONE_SHOT_LOOPS = false;
const MISSING_AUDIO_SYSTEMS = "AudioOneShot.play needs AUDIO_SYSTEMS: use an audio component so the generator adds them, or call createSystems(world, AUDIO_SYSTEMS)";

export function unknownBusError(ownerLabel: string, bus: string): Error {
    return new Error(`${ownerLabel} plays on the bus "${bus}", which AudioMixer does not define; add it to AudioMixer.buses or use the master bus ""`);
}

export class AudioOneShot extends Component {
    public clip: AudioClip | undefined = undefined;
    public volume = FULL_VOLUME;
    public pitch = NORMAL_PITCH;
    public bus = MASTER_BUS_NAME;
    public spatial = false;
    public minDistanceUnits = DEFAULT_MIN_DISTANCE_UNITS;
    public maxDistanceUnits = DEFAULT_MAX_DISTANCE_UNITS;

    public static play(world: World, clip: AudioClip, options: AudioOneShotOptions = NO_OPTIONS): void {
        const playback = world.resources.tryGet(AudioPlayback);
        if (playback === undefined || !playback.isOpen) throw new Error(MISSING_AUDIO_SYSTEMS);
        playback.refresh(world.resources);
        const busName = options.bus ?? MASTER_BUS_NAME;
        const bus = playback.busIndexOf(busName);
        if (bus === UNKNOWN_BUS) throw unknownBusError("A one-shot", busName);
        const volume = options.volume ?? FULL_VOLUME, position = options.position;
        if (position === undefined) {
            playback.computeFlatVoice(volume);
        } else {
            const xyz = asFloat32Array(position);
            playback.computeSpatialVoice(volume, xyz[X], xyz[Y], xyz[Z], options.minDistanceUnits ?? DEFAULT_MIN_DISTANCE_UNITS, options.maxDistanceUnits ?? DEFAULT_MAX_DISTANCE_UNITS);
        }
        const clipId = playback.clipIdOf(clip);
        playback.recordPlay(playback.newVoiceId(), clipId, bus, playback.voiceGain, playback.voicePan, options.pitch ?? NORMAL_PITCH, ONE_SHOT_LOOPS);
    }
}
