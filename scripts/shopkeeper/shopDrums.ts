import type {Drum} from "../audio/drumKit";
import {evened, fromFirstLoudMoment} from "../audio/recordings";
import type {Recordings} from "../audio/recordings";
import type {KitPiece} from "../audio/songArranger";
import {StereoBuffer} from "../audio/stereoBuffer";

const HIT_START = 0.2;
const FIRST_TAKE = 0;
const SECOND_TAKE = 1;

export type ShopDrums = Readonly<Record<"palm" | "finger" | "jingle" | "foot", KitPiece>>;

function copyOf(sound: StereoBuffer): StereoBuffer {
    const copy = new StereoBuffer(sound.length);
    copy.left.set(sound.left);
    copy.right.set(sound.right);
    return copy;
}

function takesOf(recordings: Recordings, files: readonly [string, string]): Drum {
    const takes = files.map(file => evened(fromFirstLoudMoment(recordings.named(file), HIT_START)));
    return (velocity, noise) => copyOf(takes[noise.next() < 0 ? FIRST_TAKE : SECOND_TAKE]).scale(velocity);
}

export function shopDrums(recordings: Recordings): ShopDrums {
    return {
        palm: {drum: takesOf(recordings, ["frame-drum/HDrumL_Hit_v2_rr1_Sum.wav", "frame-drum/HDrumL_Hit_v2_rr2_Sum.wav"]), decibels: 0, pan: -0.05},
        finger: {drum: takesOf(recordings, ["frame-drum/HDrumS_HitMuted_v2_rr1_Sum.wav", "frame-drum/HDrumS_HitMuted_v2_rr2_Sum.wav"]), decibels: -9, pan: 0.1},
        jingle: {drum: takesOf(recordings, ["tambourine/Tamb1_Shake_rr1_Mid.wav", "tambourine/Tamb1_Shake_rr2_Mid.wav"]), decibels: -17, pan: 0.2},
        foot: {drum: takesOf(recordings, ["frame-drum/HDrumL_HitMuted_v2_rr1_Sum.wav", "frame-drum/HDrumL_HitMuted_v2_rr2_Sum.wav"]), decibels: -8, pan: -0.2},
    };
}
