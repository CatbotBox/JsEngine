import {describe, expect, test} from "../../engine/testing/harness";
import {FakeAudioContext, settled} from "../../engine/testing/webAudioFakes";
import {AudioClipPreview, NO_WEB_AUDIO_TEXT} from "./audioClipPreview";
import type {ClipBytesSource} from "./audioClipPreview";

const BEEP = "sounds/beep.wav";
const HUM = "sounds/hum.wav";
const MISSING = "sounds/missing.wav";
const BEEP_SECONDS = 0.25;
const HUM_SECONDS = 2;
const UNDECODABLE = "EncodingError: not audio";

interface Previewing {
    readonly preview: AudioClipPreview;
    readonly contexts: FakeAudioContext[];
    readonly reads: string[];
}

function clipFiles(reads: string[]): ClipBytesSource {
    const files = new Map([[BEEP, new Uint8Array([1, 2])], [HUM, new Uint8Array([3])]]);
    return {
        read: async path => {
            reads.push(path);
            const bytes = files.get(path);
            if (bytes === undefined) throw new Error(`${path} was not found`);
            return bytes;
        },
    };
}

function previewing(): Previewing {
    const contexts: FakeAudioContext[] = [], reads: string[] = [];
    const preview = new AudioClipPreview(() => {
        const context = new FakeAudioContext();
        contexts.push(context);
        return context;
    }, clipFiles(reads));
    return {preview, contexts, reads};
}

async function decodeNext(context: FakeAudioContext, duration: number): Promise<void> {
    await settled();
    context.decodes.shift()!.resolve({duration});
    await settled();
}

describe("the audio clip preview", () => {
    test("the first toggle creates and resumes the context within the call, then decodes the clip and plays it straight to the destination", async () => {
        const {preview, contexts, reads} = previewing();
        preview.toggle(BEEP);
        expect([contexts.length, contexts[0].resumes, preview.stateOf(BEEP)]).toEqual([1, 1, "loading"]);
        await decodeNext(contexts[0], BEEP_SECONDS);
        const [source] = contexts[0].sources;
        expect([preview.stateOf(BEEP), preview.playingPath, preview.durationSecondsOf(BEEP), reads]).toEqual(["playing", BEEP, BEEP_SECONDS, [BEEP]]);
        expect([source.starts, source.connections[0], source.buffer]).toEqual([1, contexts[0].destination, {duration: BEEP_SECONDS}]);
        expect(contexts[0].gains.length).toBe(0);
    });

    test("toggling the playing clip stops it, and starting another clip stops the first", async () => {
        const {preview, contexts} = previewing();
        preview.toggle(BEEP);
        await decodeNext(contexts[0], BEEP_SECONDS);
        preview.toggle(HUM);
        expect([contexts[0].sources[0].stops, preview.stateOf(BEEP), preview.stateOf(HUM)]).toEqual([1, "idle", "loading"]);
        await decodeNext(contexts[0], HUM_SECONDS);
        expect(preview.stateOf(HUM)).toBe("playing");
        preview.toggle(HUM);
        expect([contexts[0].sources[1].stops, preview.stateOf(HUM), preview.playingPath, contexts.length]).toEqual([1, "idle", undefined, 1]);
    });

    test("a clip that ends by itself goes back to idle", async () => {
        const {preview, contexts} = previewing();
        preview.toggle(BEEP);
        await decodeNext(contexts[0], BEEP_SECONDS);
        contexts[0].sources[0].end();
        expect(preview.stateOf(BEEP)).toBe("idle");
    });

    test("a clip stopped while it decodes never starts", async () => {
        const {preview, contexts} = previewing();
        preview.toggle(BEEP);
        preview.toggle(BEEP);
        await decodeNext(contexts[0], BEEP_SECONDS);
        expect([contexts[0].sources.length, preview.stateOf(BEEP), preview.durationSecondsOf(BEEP)]).toEqual([0, "idle", BEEP_SECONDS]);
    });

    test("a clip that cannot be decoded or read shows a failed state with the reason, and a later toggle tries again", async () => {
        const {preview, contexts} = previewing();
        preview.toggle(BEEP);
        await settled();
        contexts[0].decodes.shift()!.reject(new Error(UNDECODABLE));
        await settled();
        expect([preview.stateOf(BEEP), preview.errorOf(BEEP), preview.playingPath]).toEqual(["failed", UNDECODABLE, undefined]);
        preview.toggle(MISSING);
        await settled();
        expect([preview.stateOf(MISSING), preview.errorOf(MISSING)]).toEqual(["failed", `${MISSING} was not found`]);
        preview.toggle(BEEP);
        expect([preview.stateOf(BEEP), preview.errorOf(BEEP)]).toEqual(["loading", undefined]);
    });

    test("without Web Audio a toggle shows a failed state instead of throwing", () => {
        let created = 0;
        const preview = new AudioClipPreview(() => {
            created++;
            return undefined;
        }, clipFiles([]));
        preview.toggle(BEEP);
        preview.toggle(BEEP);
        expect([preview.stateOf(BEEP), preview.errorOf(BEEP), created]).toEqual(["failed", NO_WEB_AUDIO_TEXT, 1]);
    });

    test("measure decodes a clip for its duration only once a preview created the context", async () => {
        const {preview, contexts, reads} = previewing();
        preview.measure(HUM);
        await settled();
        expect([contexts.length, reads]).toEqual([0, []]);
        preview.toggle(BEEP);
        preview.stop();
        preview.measure(HUM);
        await decodeNext(contexts[0], BEEP_SECONDS);
        await decodeNext(contexts[0], HUM_SECONDS);
        expect([preview.durationSecondsOf(HUM), preview.stateOf(HUM), contexts[0].sources.length]).toEqual([HUM_SECONDS, "idle", 0]);
    });

    test("listeners hear each change until they unsubscribe", async () => {
        const {preview, contexts} = previewing();
        const heard: string[] = [];
        const unsubscribe = preview.onChange(() => heard.push(preview.stateOf(BEEP)));
        preview.toggle(BEEP);
        await decodeNext(contexts[0], BEEP_SECONDS);
        preview.stop();
        unsubscribe();
        preview.toggle(BEEP);
        expect(heard).toEqual(["loading", "playing", "idle"]);
    });
});
