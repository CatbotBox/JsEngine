import {describe, expect, test} from "../../engine/testing/harness";
import {AUDIO_CHANNEL_NAME, AUDIO_OPCODES, AUDIO_REPLY_OPCODES} from "../../engine/audio/audioCommands";
import type {HostCommandReader} from "../../engine/hostCommands/hostCommandReader";
import {hostCommandRouterOf, MAX_SCOPES_PER_GAME} from "./hostCommandRouter";
import {audioRecord, FakeAudioContext, settled} from "../../engine/testing/webAudioFakes";
import {capturedConsole} from "../../engine/testing/consoleCapture";
import {connectedPage} from "./testing/fakeWorldWorker";
import type {FakeWorldWorker} from "./testing/fakeWorldWorker";
import {createWebAudioPageFeature} from "./webAudioPageFeature";
import type {WebAudioPageFeature} from "./webAudioPageFeature";
import {isWorldToPageMessage} from "./worldWorkerProtocol";
import type {HostCommandsMessage} from "./worldWorkerProtocol";

const GAMEPAD = "gamepad";
const RUMBLE = 9;
const {stop: STOP, stopAll: STOP_ALL, suspend: SUSPEND, resume: RESUME, loadClip: LOAD_CLIP} = AUDIO_OPCODES;

function message(channels: readonly string[], records: readonly (readonly number[])[], payloads: readonly ArrayBuffer[] = []): HostCommandsMessage {
    return {type: "hostCommands", channels, records: Float64Array.from(records.flat()), payloads};
}

function audio(opcode: number, ...fields: number[]): HostCommandsMessage {
    return message([AUDIO_CHANNEL_NAME], [audioRecord(opcode, ...fields)], [new ArrayBuffer(2)]);
}

function record(channel: number, opcode: number, ...fields: number[]): number[] {
    return [channel, opcode, fields.length, ...fields];
}

function seen(reader: HostCommandReader): string {
    return `${reader.channel}:${reader.opcode}(${Array.from({length: reader.fieldCount}, (_, index) => reader.field(index)).join(",")})`;
}

test("the hostCommands message is checked for shape only", () => {
    const valid = audio(STOP, 1);
    expect(isWorldToPageMessage(valid)).toBe(true);
    for (const wrong of [{records: []}, {channels: "audio"}, {payloads: undefined}]) expect(isWorldToPageMessage({...valid, ...wrong})).toBe(false);
});

describe("WorldWorkerPage host command and close listeners", () => {
    test("hostCommands messages reach every listener until it unsubscribes", () => {
        const {worker, page} = connectedPage(), received: HostCommandsMessage[] = [], sent = audio(STOP_ALL);
        const stop = page.onHostCommands(each => received.push(each));
        worker.emit(sent);
        stop();
        worker.emit(sent);
        expect(received).toEqual([sent]);
    });

    test("a quit from the world calls each close listener once, and a listener added after that runs at once", () => {
        const {worker, page} = connectedPage();
        let closes = 0;
        page.onClose(() => closes++);
        worker.emit({type: "quit"});
        worker.emit({type: "quit"});
        expect([closes, worker.terminated]).toEqual([1, true]);
        page.onClose(() => closes++);
        expect(closes).toBe(2);
    });
});

describe("hostCommandRouterOf", () => {
    test("is one router per page and dispatches each record to its channel's handler, skipping channels nobody handles", () => {
        const {worker, page} = connectedPage(), router = hostCommandRouterOf(page), handled: string[] = [];
        expect(hostCommandRouterOf(page)).toBe(router);
        router.handle(AUDIO_CHANNEL_NAME, reader => handled.push(seen(reader)));
        const stopGamepad = router.handle(GAMEPAD, reader => handled.push(seen(reader)));
        worker.emit(message(["network", AUDIO_CHANNEL_NAME, GAMEPAD], [record(1, STOP, 3), record(0, 1, 7, 8), record(2, RUMBLE, 0, 100), record(1, STOP_ALL)]));
        stopGamepad();
        worker.emit(message([GAMEPAD], [record(0, RUMBLE, 1, 50)]));
        expect(handled).toEqual([`audio:${STOP}(3)`, `gamepad:${RUMBLE}(0,100)`, `audio:${STOP_ALL}()`]);
    });

    test("each scope of a channel gets a handler of its own, which closes with its scope; a channel without scopes ignores them", () => {
        const {worker, page} = connectedPage(), router = hostCommandRouterOf(page), seenBy: string[] = [];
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
        worker.emit(message(["audio#1", "audio#2", "gamepad#1", "scopes#1"], [record(0, STOP, 5), record(1, STOP, 6), record(0, STOP, 7), record(2, RUMBLE), record(3, 1)]));
        stop();
        expect(seenBy).toEqual(["scope 1 5", "scope 2 6", "scope 1 7", "scope 1 closed", "scope 2 closed"]);
        expect(worker.posted.filter(posted => posted.type === "hostReply")).toEqual([5, 6, 7].map((voice, index) => ({
            type: "hostReply", reply: {channel: index === 1 ? "audio#2" : "audio#1", opcode: AUDIO_REPLY_OPCODES.voiceEnded, fields: [voice]},
        })));
    });

    test("a handler that throws is reported and the remaining records still play", async () => {
        const {worker, page} = connectedPage(), played: string[] = [];
        hostCommandRouterOf(page).handle(AUDIO_CHANNEL_NAME, reader => {
            if (reader.opcode === STOP) throw new Error("bad stop");
            played.push(seen(reader));
        });
        const {errors} = await capturedConsole(() => worker.emit(message([AUDIO_CHANNEL_NAME], [record(0, STOP, 1), record(0, STOP_ALL)])));
        expect([played, errors.length, errors[0].includes("bad stop")]).toEqual([[`audio:${STOP_ALL}()`], 1, true]);
    });

    test("a message with a channel that is not a string or a payload that is not an ArrayBuffer is dropped", async () => {
        const {worker, page} = connectedPage(), played: string[] = [];
        hostCommandRouterOf(page).handle(AUDIO_CHANNEL_NAME, reader => played.push(seen(reader)));
        const {errors} = await capturedConsole(() => {
            worker.emit({...audio(STOP_ALL), channels: [AUDIO_CHANNEL_NAME, 7]});
            worker.emit({...audio(STOP_ALL), payloads: ["bytes"]});
            worker.emit({...audio(STOP_ALL), records: Float64Array.of(0, STOP, -3)});
        });
        expect([played, errors.length]).toEqual([[], 3]);
    });

    test("one game gets a limited number of scopes, and another game still gets its own", async () => {
        const {worker, page} = connectedPage(), opened = new Set<number>();
        hostCommandRouterOf(page).handle(AUDIO_CHANNEL_NAME, () => undefined, () => ({play: reader => opened.add(reader.field(0)), close: () => undefined}));
        const {warnings} = await capturedConsole(() => {
            for (let scope = 0; scope < MAX_SCOPES_PER_GAME * 2; scope++) worker.emit(message([`audio#${scope}#1`], [record(0, STOP, scope)]));
            worker.emit(message(["audio#2"], [record(0, STOP, -1)]));
        });
        expect([opened.size, opened.has(-1), warnings.length]).toEqual([MAX_SCOPES_PER_GAME + 1, true, 1]);
    });
});

describe("the Web Audio page feature", () => {
    interface AudioPage {
        readonly contexts: FakeAudioContext[];
        readonly feature: WebAudioPageFeature;
        readonly worker: FakeWorldWorker;
        install(): () => void;
    }

    function audioPage(): AudioPage {
        const contexts: FakeAudioContext[] = [], {worker, page} = connectedPage();
        const feature = createWebAudioPageFeature(() => contexts[contexts.push(new FakeAudioContext()) - 1], () => () => undefined);
        return {contexts, feature, worker, install: () => feature.install({container: {} as HTMLElement, page})};
    }

    test("unlock creates and resumes the context; install plays the audio channel; uninstall stops handling and closes", () => {
        const {contexts, feature, worker, install} = audioPage();
        feature.unlock();
        const uninstall = install();
        worker.emit(audio(LOAD_CLIP, 1, 0));
        uninstall();
        worker.emit(audio(SUSPEND));
        expect(contexts.map(({resumes, decodes, closes, suspends}) => [resumes, decodes.length, closes, suspends])).toEqual([[1, 1, 1, 0]]);
    });

    test("install creates no context; the first audio record creates it suspended and plays into it", () => {
        const {contexts, worker, install} = audioPage(), uninstall = install();
        expect(contexts.length).toBe(0);
        worker.emit(audio(SUSPEND));
        expect(contexts.map(({resumes, suspends}) => [resumes, suspends])).toEqual([[0, 1]]);
        worker.emit(audio(RESUME));
        expect(contexts.map(({resumes}) => resumes)).toEqual([1]);
        uninstall();
        expect(contexts[0].closes).toBe(1);
    });

    test("every scope plays into a context of its own, so one game's pause leaves the others sounding, and closing the scope closes it", async () => {
        const {contexts, worker, install} = audioPage(), uninstall = install();
        worker.emit(message([AUDIO_CHANNEL_NAME, "audio#1", "audio#2"], [record(0, RESUME), record(1, RESUME), record(2, RESUME)]));
        await settled();
        worker.emit(message(["audio#1"], [record(0, SUSPEND)]));
        expect(contexts.map(context => context.suspends)).toEqual([0, 1, 0]);
        worker.emit(message(["scopes#1"], [record(0, 1)]));
        expect(contexts.map(context => context.closes)).toEqual([0, 1, 0]);
        uninstall();
        expect(contexts.map(context => context.closes)).toEqual([1, 1, 1]);
    });

    test("a page that never gets an audio record never creates a context, also when uninstalled", () => {
        const {contexts, worker, install} = audioPage();
        install()();
        worker.emit(audio(STOP_ALL));
        expect(contexts).toEqual([]);
    });

    test("without Web Audio it warns once and stays silent", async () => {
        const feature = createWebAudioPageFeature(() => undefined), {worker, page} = connectedPage();
        const {warnings} = await capturedConsole(() => {
            feature.unlock();
            feature.install({container: {} as HTMLElement, page});
            worker.emit(audio(STOP_ALL));
        });
        expect(warnings.length).toBe(1);
    });
});
