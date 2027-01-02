import {describe, expect, test} from "../../engine/testing/harness";
import {AUDIO_OPCODES, AUDIO_REPLY_OPCODES, LOOPING, NOT_LOOPING} from "../../engine/audio/audioCommands";
import {HostCommandReader} from "../../engine/hostCommands/hostCommandReader";
import {audioBatch, audioRecord, FakeAudioContext, settled, TEST_CURRENT_TIME_SECONDS} from "../../engine/testing/webAudioFakes";
import {capturedConsole} from "../../engine/testing/consoleCapture";
import {FrameSizes, taggedMp3} from "../../engine/testing/taggedMp3";
import type {FakeGainNode} from "../../engine/testing/webAudioFakes";
import type {HostCommandAnswer} from "./hostCommandRouter";
import {PARAM_SMOOTHING_SECONDS, WebAudioPlayer} from "./webAudioPlayer";
import {HALF} from "../../engine/math/units";
import {LAST_BUS_INDEX} from "../../engine/audio/audioDefaults";

const CLIP = 1;
const OTHER_CLIP = 2;
const VOICE = 1;
const OTHER_VOICE = 2;
const UNKNOWN_VOICE = 9;
const MASTER = 0;
const MUSIC = 1;
const SFX = 2;
const FIRST_PAYLOAD = 0;
const BUFFER = {duration: 1};
const LEFT = -1;
const QUARTER = 0.25;
const DOUBLE_RATE = 2;
const NORMAL_RATE = 1;
const FULL = 1;

interface PlayedPage {
    readonly context: FakeAudioContext;
    readonly player: WebAudioPlayer;
    readonly master: FakeGainNode;
    readonly replies: HostCommandAnswer[];
    play(...records: (readonly number[])[]): void;
    decodeAll(): Promise<void>;
}

function newPage(): PlayedPage {
    const context = new FakeAudioContext(), replies: HostCommandAnswer[] = [], reader = new HostCommandReader();
    const player = new WebAudioPlayer(context, reply => replies.push(reply));
    return {
        context,
        replies,
        player,
        master: context.gains[0],
        play(...records) {
            reader.reset(audioBatch(records, [new ArrayBuffer(4)]));
            while (reader.next()) player.play(reader);
        },
        async decodeAll() {
            for (const decode of context.decodes.splice(0)) decode.resolve(BUFFER);
            await settled();
        },
    };
}

async function pageWithClip(): Promise<PlayedPage> {
    const page = newPage();
    page.play(loadClip());
    await page.decodeAll();
    return page;
}

function loadClip(clip: number = CLIP, payload: number = FIRST_PAYLOAD): number[] {
    return audioRecord(AUDIO_OPCODES.loadClip, clip, payload);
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

function voiceGain(voice: number, gain: number): number[] {
    return audioRecord(AUDIO_OPCODES.setVoiceGain, voice, gain);
}

function voiceRate(voice: number, rate: number): number[] {
    return audioRecord(AUDIO_OPCODES.setVoiceRate, voice, rate);
}

function smoothed(value: number): object[] {
    return [{value, startTimeSeconds: TEST_CURRENT_TIME_SECONDS, timeConstantSeconds: PARAM_SMOOTHING_SECONDS}];
}

describe("WebAudioPlayer", () => {
    test("plays a clip through its voice gain and panner into the master bus and the destination, with the initial params set directly", async () => {
        const {context, player, master, play} = await pageWithClip();
        play(playVoice(VOICE, CLIP, MASTER, HALF, LEFT, DOUBLE_RATE, LOOPING));
        const [source] = context.sources, [, voice] = context.gains, [panner] = context.panners;
        expect([source.buffer, source.loop, source.starts, player.voiceCount]).toEqual([BUFFER, true, 1, 1]);
        expect([source.playbackRate.value, voice.gain.value, panner.pan.value, voice.gain.targets]).toEqual([DOUBLE_RATE, HALF, LEFT, []]);
        expect([source.connections[0] === voice, voice.connections[0] === panner, panner.connections[0] === master, master.connections[0] === context.destination]).toEqual([true, true, true, true]);
    });

    test("a voice played before its clip is loaded or decoded waits without a warning and starts once, with what it was set to meanwhile", async () => {
        for (const records of [[loadClip(), loadClip(), playVoice(VOICE)], [playVoice(VOICE), loadClip(), loadClip()]]) {
            for (const changes of [[updateVoice(VOICE, MASTER, QUARTER, HALF, DOUBLE_RATE, LOOPING)], [voiceGain(VOICE, QUARTER), voiceRate(VOICE, DOUBLE_RATE)]]) {
                const {context, player, play, decodeAll} = newPage();
                const {warnings} = await capturedConsole(() => play(...records, ...changes));
                expect([warnings, context.decodes.length, context.sources.length, player.voiceCount]).toEqual([[], 1, 0, 1]);
                await decodeAll();
                expect(context.sources.map(source => [source.starts, source.playbackRate.value, context.gains[1].gain.value, context.gains[1].gain.targets])).toEqual([[1, DOUBLE_RATE, QUARTER, []]]);
                expect([context.panners[0].pan.value, context.sources[0].loop]).toEqual(changes.length === 1 ? [HALF, true] : [0, false]);
            }
        }
    });

    test("changes move a playing voice's params smoothly from the current time, set loop directly and ignore unknown voices", async () => {
        const {context, play} = await pageWithClip();
        play(playVoice(VOICE), playVoice(OTHER_VOICE), updateVoice(VOICE, MASTER, QUARTER, HALF, DOUBLE_RATE, LOOPING), voiceGain(OTHER_VOICE, HALF), voiceRate(OTHER_VOICE, QUARTER));
        play(updateVoice(UNKNOWN_VOICE, MASTER, FULL, 0, NORMAL_RATE, NOT_LOOPING), voiceGain(UNKNOWN_VOICE, FULL), voiceRate(UNKNOWN_VOICE, NORMAL_RATE));
        const targets = context.sources.map((source, index) => [context.gains[index + 1].gain.targets, context.panners[index].pan.targets, source.playbackRate.targets, source.loop]);
        expect(targets).toEqual([[smoothed(QUARTER), smoothed(HALF), smoothed(DOUBLE_RATE), true], [smoothed(HALF), [], smoothed(QUARTER), false]]);
    });

    test("stop ends and disconnects the voice; unknown ids are ignored; a voice that ends by itself is forgotten", async () => {
        const {context, player, play} = await pageWithClip();
        play(playVoice(VOICE), playVoice(OTHER_VOICE), stopVoice(VOICE), stopVoice(VOICE), stopVoice(UNKNOWN_VOICE));
        const [stopped, ending] = context.sources;
        expect([stopped.stops, stopped.disconnects, context.gains[1].disconnects, context.panners[0].disconnects, player.voiceCount]).toEqual([1, 1, 1, 1, 1]);
        ending.end();
        expect([ending.stops, player.voiceCount]).toEqual([0, 0]);
    });

    test("a voice id played again stops the voice it replaces, whose late end does not forget the new one", async () => {
        const {context, player, play} = await pageWithClip();
        play(playVoice(VOICE));
        const [replaced] = context.sources, lateEnd = replaced.onended;
        play(playVoice(VOICE));
        lateEnd?.({} as Event);
        expect([replaced.stops, replaced.onended, context.sources[1].stops, player.voiceCount]).toEqual([1, null, 0, 1]);
    });

    test("a voice stopped before its clip arrives or decodes never starts, and a later voice of that clip does", async () => {
        for (const records of [[loadClip(), playVoice(VOICE), stopVoice(VOICE)], [playVoice(VOICE), stopVoice(VOICE), loadClip()]]) {
            const {context, player, play, decodeAll} = newPage();
            play(...records, playVoice(OTHER_VOICE));
            await decodeAll();
            expect([context.sources.length, player.voiceCount]).toEqual([1, 1]);
        }
    });

    test("stop all, or close, stops playing and waiting voices; close also closes the context, and later records do nothing", async () => {
        const stopping = await pageWithClip(), closing = await pageWithClip();
        for (const {play} of [stopping, closing]) play(loadClip(OTHER_CLIP), playVoice(VOICE), playVoice(OTHER_VOICE, OTHER_CLIP));
        stopping.play(audioRecord(AUDIO_OPCODES.stopAll));
        closing.player.close();
        closing.player.close();
        for (const {context, player, decodeAll} of [stopping, closing]) {
            await decodeAll();
            expect([context.sources.map(source => source.stops), player.voiceCount]).toEqual([[1], 0]);
        }
        closing.play(playVoice(VOICE));
        expect([stopping.context.closes, closing.context.closes, closing.context.sources.length]).toEqual([0, 1, 1]);
    });

    test("named buses are gain nodes into the master, made on first use; bus 0 is the master; a voice moves when its bus changes", async () => {
        const {context, master, play} = await pageWithClip();
        play(busGain(MUSIC, HALF), playVoice(VOICE, CLIP, MUSIC), playVoice(OTHER_VOICE, CLIP, SFX));
        const music = context.gains[1], [musicPanner, sfxPanner] = context.panners, [sfx] = sfxPanner.connections;
        expect([music.gain.value, music.connections[0] === master, musicPanner.connections[0] === music, sfx.connections[0] === master, sfx === music]).toEqual([HALF, true, true, true, false]);
        play(updateVoice(VOICE, SFX, FULL, 0, NORMAL_RATE, NOT_LOOPING));
        expect([musicPanner.connections.length, musicPanner.connections[0] === sfx]).toEqual([1, true]);
        play(busGain(MUSIC, QUARTER), busGain(MASTER, HALF), busGain(MASTER, QUARTER));
        expect([music.gain.targets, master.gain.value, master.gain.targets]).toEqual([smoothed(QUARTER), HALF, smoothed(QUARTER)]);
    });

    test("suspend and resume drive the context, and a failed resume only warns", async () => {
        const {context, play} = newPage();
        play(audioRecord(AUDIO_OPCODES.suspend), audioRecord(AUDIO_OPCODES.resume));
        expect([context.suspends, context.resumes]).toEqual([1, 1]);
        const {warnings} = await capturedConsole(async () => {
            context.failNextResume = true;
            play(audioRecord(AUDIO_OPCODES.resume));
            await settled();
        });
        expect([warnings.length, warnings[0].includes("could not resume")]).toEqual([1, true]);
    });

    test("a clip that fails to decode drops its waiting voices and leaves the warning to the world, which knows its name", async () => {
        const {context, player, play} = newPage();
        const {warnings} = await capturedConsole(async () => {
            play(loadClip(OTHER_CLIP), playVoice(VOICE, OTHER_CLIP));
            context.decodes[0].reject(new Error("not audio"));
            await settled();
            play(playVoice(OTHER_VOICE, OTHER_CLIP));
        });
        expect([context.sources.length, player.voiceCount]).toEqual([0, 0]);
        expect(warnings).toEqual([]);
    });

    test("an MP3 clip that names its loop repeats that part only, and other clips repeat as a whole", async () => {
        const {context, player, decodeAll} = newPage(), reader = new HostCommandReader();
        const mp3 = taggedMp3({LOOPSTART: "4410", LOOPLENGTH: "88200"}, FrameSizes.Safe);
        for (const bytes of [mp3.slice().buffer, new ArrayBuffer(4)]) {
            reader.reset(audioBatch([audioRecord(AUDIO_OPCODES.unloadClip, CLIP), loadClip(), playVoice(VOICE, CLIP, MASTER, FULL, 0, NORMAL_RATE, LOOPING)], [bytes]));
            while (reader.next()) player.play(reader);
            await decodeAll();
        }
        expect(context.sources.map(({loop, loopStart, loopEnd}) => [loop, loopStart, loopEnd])).toEqual([[true, 0.1, 2.1], [true, 0, 0]]);
    });

    test("it tells the world how long a decoded clip is, why one cannot be decoded, and which voices ended without being stopped", async () => {
        const {context, replies, play} = newPage();
        await capturedConsole(async () => {
            play(loadClip(), loadClip(OTHER_CLIP), playVoice(VOICE), playVoice(OTHER_VOICE, OTHER_CLIP));
            context.decodes[1].reject(new Error("not audio"));
            context.decodes[0].resolve(BUFFER);
            await settled();
        });
        const decoded = {opcode: AUDIO_REPLY_OPCODES.clipDecoded, fields: [CLIP, BUFFER.duration]};
        const failed = {opcode: AUDIO_REPLY_OPCODES.clipFailed, fields: [OTHER_CLIP], textOrNone: "not audio"};
        const ended = (voice: number): HostCommandAnswer => ({opcode: AUDIO_REPLY_OPCODES.voiceEnded, fields: [voice]});
        const byOpcode = (a: HostCommandAnswer, b: HostCommandAnswer): number => a.opcode - b.opcode;
        expect(replies.splice(0).sort(byOpcode)).toEqual([decoded, failed, ended(OTHER_VOICE)].sort(byOpcode));
        context.sources[0].end();
        play(playVoice(VOICE), stopVoice(VOICE));
        expect(replies).toEqual([ended(VOICE)]);
    });

    test("an unloaded clip ends its voices, is forgotten even while it decodes, and can be loaded again", async () => {
        const {context, player, play, decodeAll} = newPage(), unload = audioRecord(AUDIO_OPCODES.unloadClip, CLIP);
        play(loadClip(), playVoice(VOICE), unload, unload);
        expect(player.voiceCount).toBe(0);
        await decodeAll();
        expect(context.sources.length).toBe(0);
        play(loadClip(), playVoice(VOICE));
        await decodeAll();
        expect(context.sources.map(source => source.starts)).toEqual([1]);
        play(unload);
        expect([context.sources[0].stops, player.voiceCount]).toEqual([1, 0]);
    });

    test("invalid records are ignored, each kind of problem with one warning that names it", async () => {
        const problems: [named: string, records: number[][]][] = [
            ["unknown opcode", [audioRecord(99)]],
            ["number of fields", [audioRecord(AUDIO_OPCODES.stop), audioRecord(AUDIO_OPCODES.stop, VOICE, VOICE), audioRecord(AUDIO_OPCODES.setVoiceRate, VOICE), audioRecord(AUDIO_OPCODES.setVoiceGain, VOICE, HALF, HALF)]],
            ["voice id", [playVoice(0), playVoice(HALF), voiceGain(0, HALF)]],
            ["clip id", [playVoice(OTHER_VOICE, 0)]],
            ["a bus", [playVoice(OTHER_VOICE, CLIP, -1), busGain(HALF, FULL)]],
            ["a gain", [playVoice(OTHER_VOICE, CLIP, MASTER, -1), playVoice(OTHER_VOICE, CLIP, MASTER, Number.POSITIVE_INFINITY), busGain(MUSIC, -1), voiceGain(VOICE, -1), voiceGain(VOICE, Number.POSITIVE_INFINITY)]],
            ["a pan", [playVoice(OTHER_VOICE, CLIP, MASTER, FULL, DOUBLE_RATE), playVoice(OTHER_VOICE, CLIP, MASTER, FULL, Number.NaN), updateVoice(VOICE, MASTER, FULL, DOUBLE_RATE, NORMAL_RATE, NOT_LOOPING)]],
            ["a rate", [playVoice(OTHER_VOICE, CLIP, MASTER, FULL, 0, 0), voiceRate(VOICE, 0), voiceRate(VOICE, Number.NaN)]],
            ["a loop flag", [playVoice(OTHER_VOICE, CLIP, MASTER, FULL, 0, NORMAL_RATE, HALF)]],
            ["a payload", [loadClip(OTHER_CLIP, 2)]],
        ];
        for (const [named, records] of problems) {
            for (const record of records) {
                const {context, play} = await pageWithClip();
                play(playVoice(VOICE));
                const {warnings} = await capturedConsole(() => play(record, record));
                expect([record, warnings.length, warnings[0]?.includes(named)]).toEqual([record, 1, true]);
                expect([context.sources.length, context.decodes.length, context.gains.length]).toEqual([1, 0, 2]);
                expect([context.gains[1].gain.targets, context.sources[0].playbackRate.targets]).toEqual([[], []]);
            }
        }
    });
});

describe("bus numbers", () => {
    test("beyond the last bus are ignored instead of making that many buses", async () => {
        const page = await pageWithClip(), gains = page.context.gains.length;
        const {warnings} = await capturedConsole(() => page.play(busGain(LAST_BUS_INDEX + 1, HALF), busGain(1e9, HALF), playVoice(VOICE, CLIP, 1e9), updateVoice(VOICE, 1e9, FULL, 0, NORMAL_RATE, NOT_LOOPING)));
        expect([page.context.gains.length, page.player.voiceCount, warnings.length]).toEqual([gains, 0, 1]);
        page.play(busGain(LAST_BUS_INDEX, HALF));
        expect(page.context.gains.length).toBe(gains + 1);
    });
});
