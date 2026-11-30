import {describe, expect, test} from "../../engine/testing/harness";
import {AUDIO_OPCODES, LOOPING, NOT_LOOPING} from "../../engine/audio/audioCommands";
import {HostCommandReader} from "../../engine/hostCommands/hostCommandReader";
import {audioBatch, audioRecord, capturedConsole, FakeAudioContext, settled, TEST_CURRENT_TIME_SECONDS} from "./webAudioFakes";
import type {FakeGainNode, FakeSourceNode} from "./webAudioFakes";
import {PARAM_SMOOTHING_SECONDS, WebAudioPlayer} from "./webAudioPlayer";

const CLIP = 1;
const OTHER_CLIP = 2;
const VOICE = 1;
const OTHER_VOICE = 2;
const MASTER = 0;
const MUSIC = 1;
const SFX = 2;
const FIRST_PAYLOAD = 0;
const BUFFER = {duration: 1};
const LEFT = -1;
const HALF = 0.5;
const QUARTER = 0.25;
const DOUBLE_RATE = 2;
const NORMAL_RATE = 1;
const FULL = 1;

interface PlayedPage {
    readonly context: FakeAudioContext;
    readonly player: WebAudioPlayer;
    readonly master: FakeGainNode;
    play(...records: (readonly number[])[]): void;
}

function newPage(): PlayedPage {
    const context = new FakeAudioContext(), player = new WebAudioPlayer(context), reader = new HostCommandReader();
    return {
        context,
        player,
        master: context.gains[0],
        play(...records) {
            reader.reset(audioBatch(records, [new ArrayBuffer(4)]));
            while (reader.next()) player.play(reader);
        },
    };
}

function loadClip(clip: number = CLIP): number[] {
    return audioRecord(AUDIO_OPCODES.loadClip, clip, FIRST_PAYLOAD);
}

function playVoice(voice: number, clip: number = CLIP, bus: number = MASTER, gain: number = FULL, pan = 0, rate: number = NORMAL_RATE, loop: number = NOT_LOOPING): number[] {
    return audioRecord(AUDIO_OPCODES.play, voice, clip, bus, gain, pan, rate, loop);
}

function updateVoice(voice: number, bus: number, gain: number, pan: number, rate: number, loop: number): number[] {
    return audioRecord(AUDIO_OPCODES.update, voice, bus, gain, pan, rate, loop);
}

function stopVoice(voice: number): number[] {
    return audioRecord(AUDIO_OPCODES.stop, voice);
}

function busGain(bus: number, gain: number): number[] {
    return audioRecord(AUDIO_OPCODES.setBusGain, bus, gain);
}

async function decodeAll(context: FakeAudioContext): Promise<void> {
    for (const decode of context.decodes.splice(0)) decode.resolve(BUFFER);
    await settled();
}

function onlySource(context: FakeAudioContext): FakeSourceNode {
    expect(context.sources.length).toBe(1);
    return context.sources[0];
}

describe("WebAudioPlayer", () => {
    test("the master gain feeds the destination", () => {
        const {context, master} = newPage();
        expect(master.connections).toEqual([context.destination]);
    });

    test("loads a clip, then plays it through its voice gain and panner into the master bus with the initial params set directly", async () => {
        const page = newPage(), {context} = page;
        page.play(loadClip());
        expect(context.decodes.length).toBe(1);
        await decodeAll(context);
        page.play(playVoice(VOICE, CLIP, MASTER, HALF, LEFT, DOUBLE_RATE, LOOPING));
        const source = onlySource(context), voiceGain = context.gains[1], panner = context.panners[0];
        expect(source.buffer).toBe(BUFFER);
        expect(source.loop).toBe(true);
        expect(source.playbackRate.value).toBe(DOUBLE_RATE);
        expect(voiceGain.gain.value).toBe(HALF);
        expect(panner.pan.value).toBe(LEFT);
        expect(source.connections).toEqual([voiceGain]);
        expect(voiceGain.connections).toEqual([panner]);
        expect(panner.connections).toEqual([page.master]);
        expect(source.starts).toBe(1);
        expect(voiceGain.gain.targets).toEqual([]);
        expect(page.player.voiceCount).toBe(1);
    });

    test("a voice played before its clip decodes starts when the decode finishes", async () => {
        const page = newPage(), {context} = page;
        page.play(loadClip(), playVoice(VOICE));
        expect(context.sources.length).toBe(0);
        await decodeAll(context);
        expect(onlySource(context).starts).toBe(1);
    });

    test("loading the same clip twice decodes it once", () => {
        const page = newPage();
        page.play(loadClip(), loadClip());
        expect(page.context.decodes.length).toBe(1);
    });

    test("updates move params smoothly from the current time, set loop directly and ignore unknown voices", async () => {
        const page = newPage(), {context} = page;
        page.play(loadClip());
        await decodeAll(context);
        page.play(playVoice(VOICE), updateVoice(VOICE, MASTER, QUARTER, HALF, DOUBLE_RATE, LOOPING), updateVoice(OTHER_VOICE, MASTER, QUARTER, HALF, DOUBLE_RATE, LOOPING));
        const source = onlySource(context), smoothed = (value: number) => [{value, startTimeSeconds: TEST_CURRENT_TIME_SECONDS, timeConstantSeconds: PARAM_SMOOTHING_SECONDS}];
        expect(context.gains[1].gain.targets).toEqual(smoothed(QUARTER));
        expect(context.panners[0].pan.targets).toEqual(smoothed(HALF));
        expect(source.playbackRate.targets).toEqual(smoothed(DOUBLE_RATE));
        expect(source.loop).toBe(true);
        expect(context.sources.length).toBe(1);
    });

    test("an update of a waiting voice is what it starts with", async () => {
        const page = newPage(), {context} = page;
        page.play(loadClip(), playVoice(VOICE), updateVoice(VOICE, MASTER, QUARTER, HALF, DOUBLE_RATE, LOOPING));
        await decodeAll(context);
        const source = onlySource(context);
        expect([context.gains[1].gain.value, context.panners[0].pan.value, source.playbackRate.value, source.loop]).toEqual([QUARTER, HALF, DOUBLE_RATE, true]);
    });

    test("stop ends and disconnects the voice; unknown ids are ignored; a voice that ends by itself is forgotten", async () => {
        const page = newPage(), {context} = page;
        page.play(loadClip());
        await decodeAll(context);
        page.play(playVoice(VOICE), playVoice(OTHER_VOICE), stopVoice(VOICE), stopVoice(VOICE), stopVoice(VOICE + OTHER_VOICE));
        const [stopped, ending] = context.sources;
        expect(stopped.stops).toBe(1);
        expect(stopped.disconnects).toBe(1);
        expect(context.gains[1].disconnects).toBe(1);
        expect(context.panners[0].disconnects).toBe(1);
        expect(page.player.voiceCount).toBe(1);
        ending.end();
        expect(page.player.voiceCount).toBe(0);
        expect(ending.stops).toBe(0);
        page.play(updateVoice(OTHER_VOICE, MASTER, HALF, 0, NORMAL_RATE, NOT_LOOPING));
        expect(context.gains[2].gain.targets).toEqual([]);
    });

    test("a voice stopped while its clip decodes never starts", async () => {
        const page = newPage(), {context} = page;
        page.play(loadClip(), playVoice(VOICE), stopVoice(VOICE));
        await decodeAll(context);
        expect(context.sources.length).toBe(0);
        expect(page.player.voiceCount).toBe(0);
    });

    test("stop all stops playing and waiting voices", async () => {
        const page = newPage(), {context} = page;
        page.play(loadClip());
        await decodeAll(context);
        page.play(loadClip(OTHER_CLIP), playVoice(VOICE), playVoice(OTHER_VOICE, OTHER_CLIP), audioRecord(AUDIO_OPCODES.stopAll));
        expect(onlySource(context).stops).toBe(1);
        await decodeAll(context);
        expect(context.sources.length).toBe(1);
        expect(page.player.voiceCount).toBe(0);
    });

    test("named buses are gain nodes into the master, made on first use; bus 0 is the master; a voice moves when its bus changes", async () => {
        const page = newPage(), {context, master} = page;
        page.play(loadClip(), busGain(MUSIC, HALF));
        await decodeAll(context);
        const music = context.gains[1];
        expect(music.connections).toEqual([master]);
        expect(music.gain.value).toBe(HALF);
        page.play(playVoice(VOICE, CLIP, MUSIC), playVoice(OTHER_VOICE, CLIP, SFX));
        const [musicPanner, sfxPanner] = context.panners;
        expect(musicPanner.connections).toEqual([music]);
        const sfx = sfxPanner.connections[0];
        expect(sfx.connections).toEqual([master]);
        page.play(updateVoice(VOICE, SFX, FULL, 0, NORMAL_RATE, NOT_LOOPING));
        expect(musicPanner.connections).toEqual([sfx]);
        page.play(busGain(MUSIC, QUARTER), busGain(MASTER, HALF), busGain(MASTER, QUARTER));
        expect(music.gain.targets).toEqual([{value: QUARTER, startTimeSeconds: TEST_CURRENT_TIME_SECONDS, timeConstantSeconds: PARAM_SMOOTHING_SECONDS}]);
        expect(master.gain.value).toBe(HALF);
        expect(master.gain.targets).toEqual([{value: QUARTER, startTimeSeconds: TEST_CURRENT_TIME_SECONDS, timeConstantSeconds: PARAM_SMOOTHING_SECONDS}]);
    });

    test("suspend and resume drive the context, and a failed resume only warns", async () => {
        const page = newPage(), {context} = page;
        page.play(audioRecord(AUDIO_OPCODES.suspend), audioRecord(AUDIO_OPCODES.resume));
        expect([context.suspends, context.resumes]).toEqual([1, 1]);
        const {warnings} = await capturedConsole(async () => {
            context.failNextResume = true;
            page.play(audioRecord(AUDIO_OPCODES.resume));
            await settled();
        });
        expect(warnings.length).toBe(1);
        expect(warnings[0].includes("could not resume")).toBe(true);
    });

    test("a clip that fails to decode warns once naming it and drops its waiting voices", async () => {
        const page = newPage(), {context} = page;
        const {warnings} = await capturedConsole(async () => {
            page.play(loadClip(OTHER_CLIP), playVoice(VOICE, OTHER_CLIP));
            context.decodes[0].reject(new Error("not audio"));
            await settled();
            page.play(playVoice(OTHER_VOICE, OTHER_CLIP));
        });
        expect(context.sources.length).toBe(0);
        expect(page.player.voiceCount).toBe(0);
        expect(warnings.length).toBe(1);
        expect(warnings[0].includes(`clip ${OTHER_CLIP}`)).toBe(true);
    });

    test("invalid records are ignored with one warning per kind of problem", async () => {
        const page = newPage(), {context} = page;
        const {warnings} = await capturedConsole(async () => {
            page.play(loadClip());
            await decodeAll(context);
            page.play(
                audioRecord(99),
                audioRecord(AUDIO_OPCODES.stop),
                audioRecord(AUDIO_OPCODES.stop, VOICE, VOICE),
                playVoice(0),
                playVoice(HALF),
                playVoice(VOICE, 0),
                playVoice(VOICE, CLIP, -1),
                playVoice(VOICE, CLIP, MASTER, -1),
                playVoice(VOICE, CLIP, MASTER, Number.POSITIVE_INFINITY),
                playVoice(VOICE, CLIP, MASTER, FULL, DOUBLE_RATE),
                playVoice(VOICE, CLIP, MASTER, FULL, Number.NaN),
                playVoice(VOICE, CLIP, MASTER, FULL, 0, 0),
                playVoice(VOICE, CLIP, MASTER, FULL, 0, NORMAL_RATE, HALF),
                playVoice(VOICE, OTHER_CLIP),
                audioRecord(AUDIO_OPCODES.loadClip, OTHER_CLIP, DOUBLE_RATE),
                busGain(HALF, FULL),
                busGain(MUSIC, -1),
                updateVoice(VOICE, MASTER, FULL, DOUBLE_RATE, NORMAL_RATE, NOT_LOOPING),
            );
        });
        expect(context.sources.length).toBe(0);
        expect(context.decodes.length).toBe(0);
        expect(context.gains.length).toBe(1);
        expect(warnings.length).toBe(11);
    });

    test("close stops every voice and closes the context; later records do nothing", async () => {
        const page = newPage(), {context} = page;
        page.play(loadClip(), loadClip(OTHER_CLIP));
        context.decodes[0].resolve(BUFFER);
        await settled();
        page.play(playVoice(VOICE), playVoice(OTHER_VOICE, OTHER_CLIP));
        page.player.close();
        page.player.close();
        expect(onlySource(context).stops).toBe(1);
        expect(context.closes).toBe(1);
        await decodeAll(context);
        page.play(playVoice(VOICE + OTHER_VOICE));
        expect(context.sources.length).toBe(1);
    });
});
