import {describe, expect, test} from "../../engine/testing/harness";
import {audioRecord, FakeAudioContext, settled} from "../../engine/testing/webAudioFakes";
import {AUDIO_CHANNEL_NAME, AUDIO_OPCODES} from "../../engine/audio/audioCommands";
import {createWebAudioPageFeature} from "../../hosts/web/webAudioPageFeature";
import {connectWorldWorker} from "../../hosts/web/worldWorkerPage";
import type {PageTransferable, WorldWorker} from "../../hosts/web/worldWorkerPage";
import type {CellWorldDisplay} from "../../hosts/web/worldDisplay";
import type {CellSurfaceSize, HostCommandsMessage, PageToWorldMessage} from "../../hosts/web/worldWorkerProtocol";
import {EDITOR_MESSAGE_TYPE} from "../editorProtocol";
import type {EditorEventMessage, EditorMode} from "../editorProtocol";
import {AUDIO_COUNTS_HOOK} from "../project/editorUiHooks";
import type {AudioCounts} from "../project/editorUiHooks";
import {SessionAudio} from "./sessionAudio";

const SURFACE: CellSurfaceSize = {kind: "cells", columns: 80, rows: 24};
const CLIP = 1;
const FIRST_VOICE = 1;
const SECOND_VOICE = 2;
const MASTER_BUS = 0;
const FULL_GAIN = 1;
const CENTRE_PAN = 0;
const NORMAL_RATE = 1;
const LOOPING = 1;
const CLIP_BYTES = 4;
const NO_GAMEPLAY_TICKS = 0;
const CLIP_DURATION_SECONDS = 1;
const FIRST_PAYLOAD = 0;

type Listener = (event: {readonly data: unknown}) => void;

class FakeWorker implements WorldWorker {
    private readonly listeners: Listener[] = [];

    public postMessage(_message: PageToWorldMessage, _transfer: PageTransferable[]): void {
    }

    public addEventListener(type: string, listener: (event: never) => void): void {
        if (type === "message") this.listeners.push(listener as Listener);
    }

    public terminate(): void {
    }

    public emit(data: unknown): void {
        for (const listener of [...this.listeners]) listener({data});
    }
}

class RecordingContainer {
    public readonly attributes = new Map<string, string>();

    public setAttribute(name: string, value: string): void {
        this.attributes.set(name, value);
    }
}

const display: CellWorldDisplay = {
    surfaceSize: () => SURFACE,
    onResize: () => () => {},
    showStatus: () => {},
    hideStatus: () => {},
    showError: () => {},
    presentCells: () => {},
};

interface InstalledAudio {
    readonly worker: FakeWorker;
    readonly audio: SessionAudio;
    readonly contexts: FakeAudioContext[];
    readonly container: RecordingContainer;
}

function installedAudio(): InstalledAudio {
    const worker = new FakeWorker(), container = new RecordingContainer(), contexts: FakeAudioContext[] = [];
    const page = connectWorldWorker(display, worker, {name: "the audio gallery"});
    const audio = new SessionAudio(createWebAudioPageFeature(() => {
        const context = new FakeAudioContext();
        contexts.push(context);
        return context;
    }));
    audio.install({container: container as unknown as HTMLElement, page}, worker);
    return {worker, audio, contexts, container};
}

function audioMessage(records: readonly (readonly number[])[], payloads: readonly ArrayBuffer[] = []): HostCommandsMessage {
    return {type: "hostCommands", channels: [AUDIO_CHANNEL_NAME], records: Float64Array.from(records.flat()), payloads};
}

function loopingPlay(voice: number): number[] {
    return audioRecord(AUDIO_OPCODES.play, voice, CLIP, MASTER_BUS, FULL_GAIN, CENTRE_PAN, NORMAL_RATE, LOOPING);
}

function modeChanged(mode: EditorMode): EditorEventMessage {
    return {type: EDITOR_MESSAGE_TYPE, event: {kind: "modeChanged", mode, gameplayTicks: NO_GAMEPLAY_TICKS}};
}

function shownCounts(container: RecordingContainer): AudioCounts | undefined {
    const text = container.attributes.get(AUDIO_COUNTS_HOOK);
    return text === undefined ? undefined : JSON.parse(text) as AudioCounts;
}

async function playingTwoVoices({worker, contexts}: InstalledAudio): Promise<void> {
    worker.emit(audioMessage([audioRecord(AUDIO_OPCODES.loadClip, CLIP, FIRST_PAYLOAD), loopingPlay(FIRST_VOICE), loopingPlay(SECOND_VOICE)], [new ArrayBuffer(CLIP_BYTES)]));
    contexts[0].decodes[0].resolve({duration: CLIP_DURATION_SECONDS});
    await settled();
}

describe("the editor session's audio", () => {
    test("counts audio records per opcode and shows them with the live voice count on the container", async () => {
        const installed = installedAudio();
        installed.worker.emit(audioMessage([audioRecord(AUDIO_OPCODES.suspend)]));
        expect(shownCounts(installed.container)).toEqual({plays: 0, suspends: 1, resumes: 0, stopAlls: 0, liveVoices: 0});
        installed.worker.emit(audioMessage([audioRecord(AUDIO_OPCODES.stopAll), audioRecord(AUDIO_OPCODES.resume)]));
        await playingTwoVoices(installed);
        expect(shownCounts(installed.container)).toEqual({plays: 2, suspends: 1, resumes: 1, stopAlls: 1, liveVoices: 2});
    });

    test("a mode change to edit stops every voice on the page at once; other modes stop nothing", async () => {
        const installed = installedAudio();
        await playingTwoVoices(installed);
        installed.worker.emit(modeChanged("paused"));
        expect(installed.audio.counts.liveVoices).toBe(2);
        installed.worker.emit(modeChanged("edit"));
        expect(installed.audio.counts.liveVoices).toBe(0);
        expect(installed.contexts[0].sources.map(source => source.stops)).toEqual([1, 1]);
        expect(shownCounts(installed.container)?.liveVoices).toBe(0);
    });

    test("unlock resumes a player the session's records created, and creates none for a session without audio", () => {
        const silent = installedAudio();
        silent.audio.unlock();
        silent.worker.emit(modeChanged("edit"));
        expect(silent.contexts.length).toBe(0);
        const loud = installedAudio();
        loud.worker.emit(audioMessage([audioRecord(AUDIO_OPCODES.suspend)]));
        loud.audio.unlock();
        expect([loud.contexts.length, loud.contexts[0].resumes]).toEqual([1, 1]);
    });

    test("close stops playing and counting, closes the context, and a second close does nothing", async () => {
        const installed = installedAudio();
        await playingTwoVoices(installed);
        installed.audio.close();
        installed.audio.close();
        installed.worker.emit(audioMessage([loopingPlay(SECOND_VOICE + 1)]));
        expect([installed.contexts[0].closes, installed.audio.counts.plays, installed.audio.counts.liveVoices]).toEqual([1, 2, 0]);
    });
});
