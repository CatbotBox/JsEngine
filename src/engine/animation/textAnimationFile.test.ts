import {describe, expect, test} from "../testing/harness";
import {LoopMode} from "./loopMode";
import {
    isTextAnimationFile,
    migrateTextAnimationJson,
    parseTextAnimationFile,
    TEXT_ANIMATION_FILE_FORMAT,
    TEXT_ANIMATION_FILE_VERSION,
    textAnimationFileText,
} from "./textAnimationFile";

const ANIMATION_PATH = "text/flag.textanim.json";
const LABEL = `Text animation "${ANIMATION_PATH}"`;
const NEWER_VERSION = TEXT_ANIMATION_FILE_VERSION + 1;
const FRAMES = [["|>", "|"], ["|=", "|"], ["|-", "|"]];
const WAVE = {name: "wave", frames: [0, 1, 2], frameMs: 100, loop: "Loop"};
const WAVE_TIMED = {name: "wave", frames: [0, 1, 2], frameDurationsMs: [100, 100, 100], loop: "Loop"};

function animationFile(fields: object): string {
    return JSON.stringify({format: TEXT_ANIMATION_FILE_FORMAT, version: TEXT_ANIMATION_FILE_VERSION, ...fields});
}

function failure(fields: object): () => unknown {
    return () => parseTextAnimationFile(animationFile(fields), ANIMATION_PATH);
}

describe("text animation files", () => {
    test("frames and clips parse, expanding frameMs to one duration per frame", () => {
        const parsed = parseTextAnimationFile(animationFile({
            frames: FRAMES,
            clips: [WAVE, {name: "flap", frames: [2, 0], frameDurationsMs: [120, 80], loop: "PingPong"}, {name: "empty", frames: [1], frameMs: 50, loop: "Once"}],
        }), ANIMATION_PATH);
        expect(parsed.frames).toEqual(FRAMES);
        expect(parsed.clips).toEqual([
            {name: "wave", frames: [0, 1, 2], frameDurationsMs: [100, 100, 100], loop: LoopMode.Loop},
            {name: "flap", frames: [2, 0], frameDurationsMs: [120, 80], loop: LoopMode.PingPong},
            {name: "empty", frames: [1], frameDurationsMs: [50], loop: LoopMode.Once},
        ]);
    });

    test("a frame may have no rows, and rows may be empty strings", () => {
        const parsed = parseTextAnimationFile(animationFile({frames: [[], [""]], clips: [{name: "blink", frames: [0, 1], frameMs: 50, loop: "Loop"}]}));
        expect(parsed.frames).toEqual([[], [""]]);
    });

    test("the file suffix is recognised case-insensitively", () => {
        expect(isTextAnimationFile(ANIMATION_PATH)).toBe(true);
        expect(isTextAnimationFile("TEXT/FLAG.TEXTANIM.JSON")).toBe(true);
        expect(isTextAnimationFile("text/flag.spriteanim.json")).toBe(false);
    });

    test("file text is two-space JSON ending in a newline and parses back", () => {
        const document = migrateTextAnimationJson(animationFile({frames: FRAMES, clips: [WAVE]}));
        const text = textAnimationFileText(document);
        expect(text).toBe(JSON.stringify(document, null, 2) + "\n");
        expect(parseTextAnimationFile(text)).toEqual(parseTextAnimationFile(animationFile({frames: FRAMES, clips: [WAVE]})));
    });

    test("format and version errors name the file", () => {
        const parse = (source: unknown) => () => parseTextAnimationFile(source, ANIMATION_PATH);
        expect(parse("{")).toThrow(`${LABEL} is not valid JSON`);
        expect(parse("[]")).toThrow(`${LABEL}: the document must be an object, got []`);
        expect(parse(JSON.stringify({format: "jsengine-sprite-animation", version: 1}))).toThrow(`${LABEL}: format must be "${TEXT_ANIMATION_FILE_FORMAT}", got "jsengine-sprite-animation"`);
        expect(parse(JSON.stringify({format: TEXT_ANIMATION_FILE_FORMAT, version: "1"}))).toThrow(`${LABEL}: version must be a whole number, got "1"`);
        expect(parse(JSON.stringify({format: TEXT_ANIMATION_FILE_FORMAT, version: NEWER_VERSION})))
            .toThrow(`${LABEL}: version ${NEWER_VERSION} is newer than the supported version ${TEXT_ANIMATION_FILE_VERSION}`);
        expect(() => parseTextAnimationFile("[]")).toThrow("Text animation: the document must be an object, got []");
    });

    test("frame errors name the frame and row", () => {
        expect(failure({clips: [WAVE]})).toThrow(`${LABEL}: frames must be a non-empty array of frames, got nothing`);
        expect(failure({frames: [], clips: [WAVE]})).toThrow(`${LABEL}: frames must be a non-empty array of frames, got []`);
        expect(failure({frames: [["|>"], "|="], clips: [WAVE]})).toThrow(`${LABEL}: frames[1] must be an array of strings, one per row, got "|="`);
        expect(failure({frames: [["|>"], ["|=", 7]], clips: [WAVE]})).toThrow(`${LABEL}: frames[1][1] must be a string, got 7`);
    });

    test("clip errors name the clip and key", () => {
        const withClips = (...clips: unknown[]) => failure({frames: FRAMES, clips});
        expect(failure({frames: FRAMES, clips: []})).toThrow(`${LABEL}: clips must be a non-empty array of clips, got []`);
        expect(failure({frames: FRAMES})).toThrow(`${LABEL}: clips must be a non-empty array of clips, got nothing`);
        expect(withClips(WAVE, "flap")).toThrow(`${LABEL}: clips[1] must be an object, got "flap"`);
        expect(withClips({...WAVE, name: ""})).toThrow(`${LABEL}: clips[0].name must be a non-empty string, got ""`);
        expect(withClips(WAVE, {...WAVE})).toThrow(`${LABEL}: clips[1].name must be a name no earlier clip uses, got "wave"`);
        expect(withClips({...WAVE, frames: []})).toThrow(`${LABEL}: clips[0].frames must be a non-empty array of whole numbers >= 0, got []`);
        expect(withClips({...WAVE, frames: [0, -1]})).toThrow(`${LABEL}: clips[0].frames must be a non-empty array of whole numbers >= 0`);
        expect(withClips(WAVE, {...WAVE, name: "flap", frameMs: 0})).toThrow(`${LABEL}: clips[1].frameMs must be a finite number > 0, got 0`);
        expect(withClips({name: "wave", frames: [0], loop: "Loop"})).toThrow(`${LABEL}: clips[0] must be a clip with exactly one of "frameMs" or "frameDurationsMs"`);
        expect(withClips({...WAVE_TIMED, frameDurationsMs: [100, 100]}))
            .toThrow(`${LABEL}: clips[0].frameDurationsMs must be an array of 3 finite numbers > 0, one per frame, got [100,100]`);
        expect(withClips({...WAVE, loop: "Forever"})).toThrow(`${LABEL}: clips[0].loop must be one of "Once", "Loop", "PingPong", got "Forever"`);
    });

    test("flipX on a text clip throws, whatever its value", () => {
        expect(failure({frames: FRAMES, clips: [WAVE, {...WAVE, name: "flap", flipX: true}]})).toThrow(`${LABEL}: clips[1].flipX: flipX does not apply to text frames`);
        expect(failure({frames: FRAMES, clips: [{...WAVE, flipX: false}]})).toThrow(`${LABEL}: clips[0].flipX: flipX does not apply to text frames`);
    });

    test("a frame index past the frames throws naming the clip, the index and the frame count", () => {
        expect(failure({frames: FRAMES, clips: [WAVE, {name: "far", frames: [1, 3, 5], frameMs: 100, loop: "Loop"}]}))
            .toThrow(`${LABEL}: clip "far" uses frame 3, but the file has 3 frames`);
    });
});
