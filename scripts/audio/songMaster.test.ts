import {mp3LoopOf} from "../../src/engine/audio/mp3LoopTags";
import {describe, expect, test} from "../../src/engine/testing/harness";
import {CRYSTAL_BELL} from "./instruments/machines";
import {DRIVEN_BASS, SAW_PAD} from "./instruments/synths";
import {ELECTRONIC_KIT} from "./kits/electronicKit";
import {decodeAudio, mp3EncoderIsInstalled} from "./encodedAudio";
import {largestStep, loopJoinStep, stepBetween} from "./loopJoin";
import {integratedLoudness} from "./loudness";
import {RENDER_RATE_HZ, samplesIn} from "./renderRate";
import {loopingMp3Of} from "./songFile";
import {renderSong, songSeconds} from "./songMaster";
import type {Song} from "./songMaster";
import {bass, drums, melody, pad} from "./songParts";

const TUNE: Song = {
    file: "tune",
    beatsPerMinute: 120,
    seed: 1,
    tracks: {
        lead: {voice: CRYSTAL_BELL, level: -4, room: 0.3, echo: 0.3},
        pad: {voice: SAW_PAD, level: -10, room: 0.3},
        bass: {voice: DRIVEN_BASS, level: -6, duck: {depth: 0.5, recoverSeconds: 0.05}},
    },
    kit: ELECTRONIC_KIT,
    drumLevel: -5,
    drumRoom: 0.1,
    sections: [{
        chords: ["Am7", "F"],
        parts: [melody("lead", ["A4 - - - C5 - - - E5 - - - . . . .", "F5 - - - - - - - C5 - - - - - - -"]), pad("pad"), bass("bass", "r---r---f---o---"), drums([{kick: "X...x...X...x...", hat: "..x...x...x...x."}])],
    }],
    echo: {delaySteps: 3, feedback: 0.4, dampingHz: 4000},
    room: {decaySeconds: 1.5, size: 1, dampingHz: 5000, lowCutHz: 200, preDelaySeconds: 0.01},
    glue: {thresholdDecibels: -22, ratio: 2, attackSeconds: 0.02, releaseSeconds: 0.15},
    loudness: -16,
};

describe("renderSong", () => {
    const song = renderSong(TUNE);

    test("fills exactly its bars at the loudness asked for, without clipping", () => {
        expect(song.length).toBe(songSeconds(TUNE) * RENDER_RATE_HZ);
        expect(integratedLoudness(song)).toBeCloseTo(TUNE.loudness, 0);
        expect(song.peak()).toBeLessThan(0.85);
    });

    test("rings over its end into its start, so the loop joins without a click", () => {
        expect(loopJoinStep(song)).toBeLessThan(largestStep(song) / 2);
        expect(song.left.subarray(0, 40).some(sample => Math.abs(sample) > 0.0001)).toBe(true);
    });

    test("renders the same samples every time", () => {
        expect(renderSong(TUNE).left).toEqual(song.left);
    });

    test("an ending fades to silence instead of looping", () => {
        const sting = renderSong({...TUNE, endingFadeSeconds: 0.5});
        expect(Math.abs(sting.left[sting.length - 1])).toBeLessThan(0.0001);
    });

    test("refuses a bar with a missing step", () => {
        expect(() => renderSong({...TUNE, sections: [{chords: ["Am"], parts: [bass("bass", "r---r---f---o--")]}]})).toThrow("has 15 steps, not 16");
    });

    if (mp3EncoderIsInstalled()) {
        test("as MP3 it repeats its start after its end, and its tags name a loop of its exact length that joins without a click", () => {
            const mp3 = loopingMp3Of(song), played = decodeAudio(mp3), loop = mp3LoopOf(mp3)!;
            const [start, end] = [loop.startSeconds, loop.endSeconds].map(samplesIn);
            expect(end - start).toBe(song.length);
            expect(played.length).toBeGreaterThan(end);
            expect(stepBetween(played, end - 1, start)).toBeLessThan(largestStep(song));
            expect(loopingMp3Of(song)).toEqual(mp3);
        });
    }
});
