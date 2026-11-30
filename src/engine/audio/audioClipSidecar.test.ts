import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {AUDIO_CLIP_ASSET_TYPE} from "./audioClip";
import {
    AUDIO_CLIP_SIDECAR_FORMAT,
    AUDIO_CLIP_SIDECAR_VERSION,
    audioClipPreloadsByDefault,
    audioClipSidecarText,
    isAudioClipSidecarFile,
    migrateAudioClipSidecarJson,
    parseAudioClipSidecar,
    serializeAudioClipSidecar,
} from "./audioClipSidecar";

const CLIP_PATH = "sounds/hum.wav";
const SIDECAR_PATH = "sounds/hum.wav.clip.json";
const NEWER_VERSION = AUDIO_CLIP_SIDECAR_VERSION + 1;

function sidecarJson(fields: object): string {
    return JSON.stringify({format: AUDIO_CLIP_SIDECAR_FORMAT, version: AUDIO_CLIP_SIDECAR_VERSION, ...fields});
}

describe("audio clip sidecars", () => {
    test("a clip's sidecar sits beside it with a .clip.json suffix", () => {
        expect(AUDIO_CLIP_ASSET_TYPE.sidecarFiles!(CLIP_PATH)).toEqual([SIDECAR_PATH]);
        expect([isAudioClipSidecarFile(SIDECAR_PATH), isAudioClipSidecarFile("SOUNDS/HUM.WAV.CLIP.JSON"), isAudioClipSidecarFile(CLIP_PATH)]).toEqual([true, true, false]);
    });

    test("parses preload", () => {
        expect(parseAudioClipSidecar(sidecarJson({preload: false}), SIDECAR_PATH)).toEqual({preload: false});
        expect(parseAudioClipSidecar(sidecarJson({preload: true}), SIDECAR_PATH)).toEqual({preload: true});
    });

    test("errors name the file and the key", () => {
        expect(() => parseAudioClipSidecar("{", SIDECAR_PATH)).toThrow(`"${SIDECAR_PATH}" is not valid JSON`);
        expect(() => parseAudioClipSidecar("[]", SIDECAR_PATH)).toThrow(`"${SIDECAR_PATH}": the document must be an object`);
        expect(() => parseAudioClipSidecar(JSON.stringify({format: "jsengine-scene", version: 1, preload: true}), SIDECAR_PATH)).toThrow(`"${SIDECAR_PATH}": format must be`);
        expect(() => parseAudioClipSidecar(JSON.stringify({format: AUDIO_CLIP_SIDECAR_FORMAT, version: "1", preload: true}), SIDECAR_PATH)).toThrow(`"${SIDECAR_PATH}": version must be a whole number`);
        expect(() => parseAudioClipSidecar(sidecarJson({preload: "no"}), SIDECAR_PATH)).toThrow(`"${SIDECAR_PATH}": preload must be true or false`);
        expect(() => parseAudioClipSidecar(sidecarJson({}), SIDECAR_PATH)).toThrow(`"${SIDECAR_PATH}": preload must be true or false`);
    });

    test("a newer version throws", () => {
        const newer = JSON.stringify({format: AUDIO_CLIP_SIDECAR_FORMAT, version: NEWER_VERSION, preload: true});
        expect(() => parseAudioClipSidecar(newer, SIDECAR_PATH)).toThrow(`version ${NEWER_VERSION} is newer than the supported version ${AUDIO_CLIP_SIDECAR_VERSION}`);
    });

    test("the current version migrates to itself and writes back as indented JSON", () => {
        const migrated = migrateAudioClipSidecarJson(sidecarJson({preload: false}), SIDECAR_PATH);
        expect(audioClipSidecarText(migrated)).toBe(`${JSON.stringify(migrated, null, 2)}\n`);
    });

    test("a serialized sidecar is the whole indented document and parses back to the same settings", () => {
        expect(serializeAudioClipSidecar({preload: false})).toBe(`${JSON.stringify({format: AUDIO_CLIP_SIDECAR_FORMAT, version: AUDIO_CLIP_SIDECAR_VERSION, preload: false}, null, 2)}
`);
        for (const preload of [true, false]) expect(parseAudioClipSidecar(serializeAudioClipSidecar({preload}), SIDECAR_PATH)).toEqual({preload});
    });

    test("a clip preloads by default unless its sidecar says otherwise", () => {
        const withSidecar = new MemoryPlatform({files: {[CLIP_PATH]: "RIFF", [SIDECAR_PATH]: sidecarJson({preload: false})}});
        const withoutSidecar = new MemoryPlatform({files: {[CLIP_PATH]: "RIFF"}});
        expect(audioClipPreloadsByDefault(CLIP_PATH, withSidecar.files)).toBe(false);
        expect(audioClipPreloadsByDefault(CLIP_PATH, withoutSidecar.files)).toBe(true);
        expect(AUDIO_CLIP_ASSET_TYPE.preloadsByDefault!(CLIP_PATH, withSidecar.files)).toBe(false);
    });
});
