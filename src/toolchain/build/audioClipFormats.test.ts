import {describe, expect, test} from "../../engine/testing/harness";
import {audioClipFormatWarnings} from "./audioClipFormats";

const CLIP_PATHS: readonly string[] = ["audio/sounds/beep.wav", "audio/sounds/theme.MP3", "audio/sounds/rain.ogg", "audio/sounds/voice.opus", "audio/sprites/ship.png"];

describe("audio clip formats per target", () => {
    test("the web target warns for each Ogg or Opus clip, naming the file and why", () => {
        const warnings = audioClipFormatWarnings("web", CLIP_PATHS);
        expect(warnings.length).toBe(2);
        expect(warnings[0].startsWith("audio/sounds/rain.ogg may not play on the web target: ")).toBe(true);
        expect(warnings[1].startsWith("audio/sounds/voice.opus may not play on the web target: ")).toBe(true);
        expect(warnings.every(warning => warning.includes("Ogg Vorbis nor Ogg Opus"))).toBe(true);
    });

    test("the window target plays all four formats", () => {
        expect(audioClipFormatWarnings("window", CLIP_PATHS)).toEqual([]);
    });
});
