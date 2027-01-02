import {encodeMp3, decodeAudio} from "./encodedAudio";
import type {SampleLoop} from "./encodedAudio";
import {largestStep, stepBetween} from "./loopJoin";
import {samplesIn} from "./renderRate";
import {renderSong} from "./songMaster";
import type {Song} from "./songMaster";
import {StereoBuffer} from "./stereoBuffer";

const MUSIC_QUALITY = 4;
const LOOP_START_SECONDS = 0.1;
const REPEATED_START_SECONDS = 0.25;

function withRepeatedStart(loop: StereoBuffer): StereoBuffer {
    const repeated = samplesIn(REPEATED_START_SECONDS), longer = new StereoBuffer(loop.length + repeated);
    for (const [to, from] of [[longer.left, loop.left], [longer.right, loop.right]]) {
        to.set(from);
        to.set(from.subarray(0, repeated), loop.length);
    }
    return longer;
}

export function loopingMp3Of(loop: StereoBuffer): Uint8Array {
    const place: SampleLoop = {start: samplesIn(LOOP_START_SECONDS), length: loop.length}, end = place.start + place.length;
    const mp3 = encodeMp3(withRepeatedStart(loop), MUSIC_QUALITY, place), played = decodeAudio(mp3);
    if (played.length <= end) throw new Error(`plays ${played.length} samples, which end before its loop does at ${end}`);
    if (stepBetween(played, end - 1, place.start) > largestStep(loop)) throw new Error("clicks where it loops");
    return mp3;
}

export function songFileOf(song: Song): Uint8Array {
    const rendered = renderSong(song);
    if (song.endingFadeSeconds !== undefined) return encodeMp3(rendered, MUSIC_QUALITY);
    try {
        return loopingMp3Of(rendered);
    } catch (error) {
        throw new Error(`${song.file} cannot be stored`, {cause: error});
    }
}
