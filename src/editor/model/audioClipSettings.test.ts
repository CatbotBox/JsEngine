import {describe, expect, test} from "../../engine/testing/harness";
import {serializeAudioClipSidecar} from "../../engine/audio/audioClipSidecar";
import {clipPreloadLabel, settingsFilePreloads, writeClipPreload} from "./audioClipSettings";
import {projectTreeOf} from "./memoryProjectTree";
import type {MemoryProjectTree} from "./memoryProjectTree";
import {EntityRefs, UndoStack} from "./undoStack";
import type {EditorRequester} from "./undoStack";

const CLIP_PATH = "sounds/hum.wav";
const SIDECAR_PATH = "sounds/hum.wav.clip.json";
const HAND_WRITTEN_SIDECAR = "{\"format\":\"jsengine-audio-clip\",\"version\":1,\"preload\":false}";
const NO_WORLD = {} as EditorRequester;

function projectWith(sidecarText?: string): {readonly files: MemoryProjectTree, readonly history: UndoStack} {
    const files = projectTreeOf({[CLIP_PATH]: new Uint8Array([1]), ...(sidecarText === undefined ? {} : {[SIDECAR_PATH]: sidecarText})});
    return {files, history: new UndoStack({client: NO_WORLD, refs: new EntityRefs(), files})};
}

describe("a clip's Preload setting", () => {
    test("a clip without a sidecar preloads; turning Preload off writes the sidecar, and undo removes it again", async () => {
        const {files, history} = projectWith();
        expect(await settingsFilePreloads(files, SIDECAR_PATH)).toBe(true);
        const command = await writeClipPreload(files, CLIP_PATH, false);
        history.push(command);
        expect([command.label, files.text(SIDECAR_PATH), await settingsFilePreloads(files, SIDECAR_PATH)]).toEqual([clipPreloadLabel(CLIP_PATH, false), serializeAudioClipSidecar({preload: false}), false]);
        await history.undo();
        expect([files.files.has(SIDECAR_PATH), await settingsFilePreloads(files, SIDECAR_PATH)]).toEqual([false, true]);
    });

    test("turning Preload on writes preload true rather than deleting the sidecar, and undo restores its exact text", async () => {
        const {files, history} = projectWith(HAND_WRITTEN_SIDECAR);
        expect(await settingsFilePreloads(files, SIDECAR_PATH)).toBe(false);
        history.push(await writeClipPreload(files, CLIP_PATH, true));
        expect([files.text(SIDECAR_PATH), await settingsFilePreloads(files, SIDECAR_PATH)]).toEqual([serializeAudioClipSidecar({preload: true}), true]);
        await history.undo();
        expect(files.text(SIDECAR_PATH)).toBe(HAND_WRITTEN_SIDECAR);
        await history.redo();
        expect(await settingsFilePreloads(files, SIDECAR_PATH)).toBe(true);
    });

    test("a broken sidecar is reported naming the file", async () => {
        const {files} = projectWith("{");
        let failure = "";
        await settingsFilePreloads(files, SIDECAR_PATH).catch((error: unknown) => failure = String(error));
        expect(failure.includes(SIDECAR_PATH)).toBe(true);
    });

    test("the undo step names what it turned the clip into", () => {
        expect([clipPreloadLabel(CLIP_PATH, true), clipPreloadLabel(CLIP_PATH, false)]).toEqual(["Preload hum.wav", "Load on Demand hum.wav"]);
    });
});
