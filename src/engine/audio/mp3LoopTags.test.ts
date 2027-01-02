import {describe, expect, test} from "../testing/harness";
import {mp3LoopOf} from "./mp3LoopTags";
import {FrameSizes, MPEG_1_AT_44100_HZ, MPEG_1_AT_48000_HZ, taggedMp3} from "../testing/taggedMp3";

const START_SAMPLES = 4410;
const LENGTH_SAMPLES = 88200;
const LOOP_TEXTS = {LOOPSTART: `${START_SAMPLES}`, LOOPLENGTH: `${LENGTH_SAMPLES}`};
const TEXTS_WITHOUT_LOOP: readonly Readonly<Record<string, string>>[] = [
    {}, {LOOPSTART: "1"}, {LOOPLENGTH: "1"}, {...LOOP_TEXTS, LOOPSTART: "-1"}, {...LOOP_TEXTS, LOOPLENGTH: "0"},
];

describe("the loop an MP3 file names in its tags", () => {
    test("is read in seconds at the file's own sample rate, in both sizes of tag frame", () => {
        for (const sizes of [FrameSizes.Plain, FrameSizes.Safe]) {
            expect(mp3LoopOf(taggedMp3({TITLE: "x".repeat(200), ...LOOP_TEXTS}, sizes))).toEqual({startSeconds: 0.1, endSeconds: 2.1});
        }
        expect(mp3LoopOf(taggedMp3(LOOP_TEXTS, FrameSizes.Safe, MPEG_1_AT_48000_HZ))).toEqual({startSeconds: START_SAMPLES / 48000, endSeconds: (START_SAMPLES + LENGTH_SAMPLES) / 48000});
    });

    test("is absent from other files, and where a tag is missing, no number, empty or cut off", () => {
        const whole = taggedMp3(LOOP_TEXTS, FrameSizes.Safe);
        const withoutLoop: Uint8Array[] = [
            new Uint8Array(), new Uint8Array(MPEG_1_AT_44100_HZ), new Uint8Array([...whole].slice(0, 30)),
            ...TEXTS_WITHOUT_LOOP.map(texts => taggedMp3(texts, FrameSizes.Safe)),
            taggedMp3(LOOP_TEXTS, FrameSizes.Safe, []),
        ];
        expect(withoutLoop.map(mp3LoopOf)).toEqual(withoutLoop.map(() => undefined));
    });
});
