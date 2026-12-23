import {describe, expect, test} from "../../engine/testing/harness";
import {AUDIO_CHANNEL_NAME, AUDIO_OPCODES, AUDIO_REPLY_OPCODES} from "../../engine/audio/audioCommands";
import type {HostCommandReader} from "../../engine/hostCommands/hostCommandReader";
import {hostCommandRouterOf} from "./hostCommandRouter";
import type {PageHostContext} from "./pageHostFeature";
import {audioRecord, FakeAudioContext, settled} from "../../engine/testing/webAudioFakes";
import {capturedConsole} from "../../engine/testing/consoleCapture";
import {createWebAudioPageFeature} from "./webAudioPageFeature";
import {connectWorldWorker} from "./worldWorkerPage";
import type {PageTransferable, WorldWorker, WorldWorkerPage} from "./worldWorkerPage";
import type {CellWorldDisplay} from "./worldDisplay";
import {isWorldToPageMessage} from "./worldWorkerProtocol";
import type {CellSurfaceSize, HostCommandsMessage, PageToWorldMessage} from "./worldWorkerProtocol";

const GAMEPAD = "gamepad";
const RUMBLE = 9;
const SURFACE: CellSurfaceSize = {kind: "cells", columns: 80, rows: 24};
const NO_ARGUMENTS = 0;

type Listener = (event: {readonly data: unknown}) => void;

class FakeWorker implements WorldWorker {
    public readonly posted: PageToWorldMessage[] = [];
    public terminated = false;
    private readonly listeners: Listener[] = [];

    public postMessage(message: PageToWorldMessage, _transfer: PageTransferable[]): void {
        this.posted.push(message);
    }

    public addEventListener(type: string, listener: (event: never) => void): void {
        if (type === "message") this.listeners.push(listener as Listener);
    }

    public terminate(): void {
        this.terminated = true;
    }

    public emit(data: unknown): void {
        for (const listener of [...this.listeners]) listener({data});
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

function connectedPage(): {readonly worker: FakeWorker, readonly page: WorldWorkerPage} {
    const worker = new FakeWorker();
    return {worker, page: connectWorldWorker(display, worker, {name: "the audio demo"})};
}

function message(channels: readonly string[], records: readonly (readonly number[])[], payloads: readonly ArrayBuffer[] = []): HostCommandsMessage {
    return {type: "hostCommands", channels, records: Float64Array.from(records.flat()), payloads};
}

function record(channel: number, opcode: number, ...fields: number[]): number[] {
    return [channel, opcode, fields.length, ...fields];
}

function seen(reader: HostCommandReader): string {
    const fields: number[] = [];
    for (let i = 0; i < reader.fieldCount; i++) fields.push(reader.field(i));
    return `${reader.channel}:${reader.opcode}(${fields.join(",")})`;
}

describe("the hostCommands message", () => {
    test("is checked for shape only", () => {
        expect(isWorldToPageMessage(message([AUDIO_CHANNEL_NAME], [record(0, AUDIO_OPCODES.stop, 1)], [new ArrayBuffer(1)]))).toBe(true);
        expect(isWorldToPageMessage({type: "hostCommands", channels: [], records: [], payloads: []})).toBe(false);
        expect(isWorldToPageMessage({type: "hostCommands", channels: "audio", records: new Float64Array(NO_ARGUMENTS), payloads: []})).toBe(false);
        expect(isWorldToPageMessage({type: "hostCommands", channels: [], records: new Float64Array(NO_ARGUMENTS)})).toBe(false);
    });
});

describe("WorldWorkerPage host command and close listeners", () => {
    test("hostCommands messages reach every listener until it unsubscribes", () => {
        const {worker, page} = connectedPage();
        const received: HostCommandsMessage[] = [];
        const stop = page.onHostCommands(each => received.push(each));
        const sent = message([AUDIO_CHANNEL_NAME], [record(0, AUDIO_OPCODES.stopAll)]);
        worker.emit(sent);
        stop();
        worker.emit(sent);
        expect(received).toEqual([sent]);
    });

    test("close calls each close listener once, and a listener added after close runs at once", () => {
        const {worker, page} = connectedPage();
        let closes = 0;
        page.onClose(() => closes++);
        page.close();
        page.close();
        worker.emit({type: "quit"});
        expect(closes).toBe(1);
        page.onClose(() => closes++);
        expect(closes).toBe(2);
        expect(worker.terminated).toBe(true);
    });

    test("a quit from the world closes the page and runs the close listeners", () => {
        const {worker, page} = connectedPage();
        let closes = 0;
        page.onClose(() => closes++);
        worker.emit({type: "quit"});
        expect(closes).toBe(1);
    });
});

describe("hostCommandRouterOf", () => {
    test("is one router per page and dispatches each record to its channel's handler, skipping channels nobody handles", () => {
        const {worker, page} = connectedPage();
        const router = hostCommandRouterOf(page);
        expect(hostCommandRouterOf(page)).toBe(router);
        const audio: string[] = [], gamepad: string[] = [];
        router.handle(AUDIO_CHANNEL_NAME, reader => audio.push(seen(reader)));
        const stopGamepad = router.handle(GAMEPAD, reader => gamepad.push(seen(reader)));
        worker.emit(message(["network", AUDIO_CHANNEL_NAME, GAMEPAD], [
            record(1, AUDIO_OPCODES.stop, 3),
            record(0, 1, 7, 8),
            record(2, RUMBLE, 0, 100),
            record(1, AUDIO_OPCODES.stopAll),
        ]));
        stopGamepad();
        worker.emit(message([GAMEPAD], [record(0, RUMBLE, 1, 50)]));
        expect(audio).toEqual([`audio:${AUDIO_OPCODES.stop}(3)`, `audio:${AUDIO_OPCODES.stopAll}()`]);
        expect(gamepad).toEqual([`gamepad:${RUMBLE}(0,100)`]);
    });

    test("each scope of a channel gets a handler of its own, which closes with its scope; a channel without scopes ignores them", () => {
        const {worker, page} = connectedPage();
        const router = hostCommandRouterOf(page), seenBy: string[] = [];
        let opened = 0;
        const stop = router.handle(AUDIO_CHANNEL_NAME, () => seenBy.push("page"), reply => {
            const name = `scope ${++opened}`;
            return {
                play: reader => {
                    seenBy.push(`${name} ${reader.field(0)}`);
                    reply({opcode: AUDIO_REPLY_OPCODES.voiceEnded, fields: [reader.field(0)]});
                },
                close: () => seenBy.push(`${name} closed`),
            };
        });
        router.handle(GAMEPAD, () => seenBy.push("gamepad"));
        worker.emit(message(["audio#1", "audio#2", "gamepad#1", "scopes#1"], [record(0, AUDIO_OPCODES.stop, 5), record(1, AUDIO_OPCODES.stop, 6), record(0, AUDIO_OPCODES.stop, 7), record(2, RUMBLE), record(3, 1)]));
        stop();
        expect(seenBy).toEqual(["scope 1 5", "scope 2 6", "scope 1 7", "scope 1 closed", "scope 2 closed"]);
        expect(worker.posted.filter(posted => posted.type === "hostReply")).toEqual([5, 6, 7].map((voice, index) => ({
            type: "hostReply", reply: {channel: index === 1 ? "audio#2" : "audio#1", opcode: AUDIO_REPLY_OPCODES.voiceEnded, fields: [voice]},
        })));
    });

    test("a handler that throws is reported and the remaining records still play", async () => {
        const {worker, page} = connectedPage();
        const played: string[] = [];
        hostCommandRouterOf(page).handle(AUDIO_CHANNEL_NAME, reader => {
            if (reader.opcode === AUDIO_OPCODES.stop) throw new Error("bad stop");
            played.push(seen(reader));
        });
        const {errors} = await capturedConsole(() => worker.emit(message([AUDIO_CHANNEL_NAME], [record(0, AUDIO_OPCODES.stop, 1), record(0, AUDIO_OPCODES.stopAll)])));
        expect(played).toEqual([`audio:${AUDIO_OPCODES.stopAll}()`]);
        expect(errors.length).toBe(1);
        expect(errors[0].includes("bad stop")).toBe(true);
    });

    test("a message with a channel that is not a string or a payload that is not an ArrayBuffer is dropped", async () => {
        const {worker, page} = connectedPage();
        const played: string[] = [];
        hostCommandRouterOf(page).handle(AUDIO_CHANNEL_NAME, reader => played.push(seen(reader)));
        const {errors} = await capturedConsole(() => {
            worker.emit({type: "hostCommands", channels: [AUDIO_CHANNEL_NAME, 7], records: Float64Array.from(record(0, AUDIO_OPCODES.stopAll)), payloads: []});
            worker.emit({type: "hostCommands", channels: [AUDIO_CHANNEL_NAME], records: Float64Array.from(record(0, AUDIO_OPCODES.stopAll)), payloads: ["bytes"]});
        });
        expect(played).toEqual([]);
        expect(errors.length).toBe(2);
    });
});

describe("the Web Audio page feature", () => {
    function contextOf(page: WorldWorkerPage): PageHostContext {
        return {container: {} as HTMLElement, page};
    }

    test("unlock creates and resumes the context; install plays the audio channel; uninstall stops voices, stops handling and closes", async () => {
        const contexts: FakeAudioContext[] = [];
        const feature = createWebAudioPageFeature(() => {
            const context = new FakeAudioContext();
            contexts.push(context);
            return context;
        });
        feature.unlock?.();
        expect(contexts.length).toBe(1);
        expect(contexts[0].resumes).toBe(1);
        const {worker, page} = connectedPage();
        const uninstall = feature.install(contextOf(page));
        expect(contexts.length).toBe(1);
        const context = contexts[0];
        worker.emit(message([AUDIO_CHANNEL_NAME], [audioRecord(AUDIO_OPCODES.loadClip, 1, 0)], [new ArrayBuffer(2)]));
        expect(context.decodes.length).toBe(1);
        uninstall();
        expect(context.closes).toBe(1);
        worker.emit(message([AUDIO_CHANNEL_NAME], [audioRecord(AUDIO_OPCODES.suspend)]));
        expect(context.suspends).toBe(0);
    });

    test("install creates no context; the first audio record creates it suspended and plays into it", () => {
        const contexts: FakeAudioContext[] = [];
        const feature = createWebAudioPageFeature(() => {
            const context = new FakeAudioContext();
            contexts.push(context);
            return context;
        });
        const {worker, page} = connectedPage();
        const uninstall = feature.install(contextOf(page));
        expect([contexts.length, feature.player]).toEqual([0, undefined]);
        worker.emit(message([AUDIO_CHANNEL_NAME], [audioRecord(AUDIO_OPCODES.suspend)]));
        expect(contexts.length).toBe(1);
        expect([contexts[0].resumes, contexts[0].suspends, feature.player !== undefined]).toEqual([0, 1, true]);
        worker.emit(message([AUDIO_CHANNEL_NAME], [audioRecord(AUDIO_OPCODES.resume)]));
        expect([contexts.length, contexts[0].resumes]).toEqual([1, 1]);
        uninstall();
        expect([contexts[0].closes, feature.player]).toEqual([1, undefined]);
    });

    test("every scope plays into a context of its own, so one game's pause leaves the others sounding, and closing the scope closes it", async () => {
        const contexts: FakeAudioContext[] = [];
        const feature = createWebAudioPageFeature(() => {
            const context = new FakeAudioContext();
            contexts.push(context);
            return context;
        }, () => () => undefined);
        const {worker, page} = connectedPage();
        const uninstall = feature.install(contextOf(page));
        worker.emit(message([AUDIO_CHANNEL_NAME, "audio#1", "audio#2"], [record(0, AUDIO_OPCODES.resume), record(1, AUDIO_OPCODES.resume), record(2, AUDIO_OPCODES.resume)]));
        await settled();
        worker.emit(message(["audio#1"], [record(0, AUDIO_OPCODES.suspend)]));
        expect(contexts.map(context => context.suspends)).toEqual([0, 1, 0]);
        worker.emit(message(["scopes#1"], [record(0, 1)]));
        expect(contexts.map(context => context.closes)).toEqual([0, 1, 0]);
        uninstall();
        expect(contexts.map(context => context.closes)).toEqual([1, 1, 1]);
    });

    test("a page that never gets an audio record never creates a context, also when uninstalled", () => {
        let created = 0;
        const feature = createWebAudioPageFeature(() => {
            created++;
            return new FakeAudioContext();
        });
        const {worker, page} = connectedPage();
        feature.install(contextOf(page))();
        worker.emit(message([AUDIO_CHANNEL_NAME], [audioRecord(AUDIO_OPCODES.stopAll)]));
        expect(created).toBe(0);
    });

    test("without Web Audio it warns once and stays silent", async () => {
        const feature = createWebAudioPageFeature(() => undefined);
        const {warnings} = await capturedConsole(() => {
            feature.unlock?.();
            const {worker, page} = connectedPage();
            feature.install(contextOf(page))();
            worker.emit(message([AUDIO_CHANNEL_NAME], [audioRecord(AUDIO_OPCODES.stopAll)]));
        });
        expect(warnings.length).toBe(1);
    });
});
