import type {StereoBuffer} from "../stereoBuffer";
import type {SeededNoise} from "../synthNoise";

export interface VoiceNote {
    readonly hz: number;
    readonly holdSeconds: number;
    readonly velocity: number;
}

export type Voice = (note: VoiceNote, noise: SeededNoise) => StereoBuffer;
