import {describe, expect, test} from "../../engine/testing/harness";
import {AUDIO_CHANNEL_NAME, AUDIO_OPCODES} from "../../engine/audio/audioCommands";
import type {HostCommandReader} from "../../engine/hostCommands/hostCommandReader";
import {hostCommandRouterOf} from "./hostCommandRouter";
import {audioRecord, FakeAudioContext} from "../../engine/testing/webAudioFakes";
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

    test("closing the page or a quit from the world calls each close listener once, and a listener added after that runs at once", () => {
        const quit = connectedPage(), closed = connectedPage();
        for (const {worker, page} of [quit, closed]) {
            let closes = 0;
            page.onClose(() => closes++);
            if (page === quit.page) worker.emit({type: "quit"});
            page.close();
            page.close();
            expect([closes, worker.terminated]).toEqual([1, true]);
            page.onClose(() => closes++);
            expect(closes).toBe(2);
        }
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
        });
        expect([played, errors.length]).toEqual([[], 2]);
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
        const feature = createWebAudioPageFeature(() => contexts[contexts.push(new FakeAudioContext()) - 1]);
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
        const {contexts, feature, worker, install} = audioPage(), uninstall = install();
        expect([contexts.length, feature.player]).toEqual([0, undefined]);
        worker.emit(audio(SUSPEND));
        expect(contexts.map(({resumes, suspends}) => [resumes, suspends])).toEqual([[0, 1]]);
        worker.emit(audio(RESUME));
        expect(contexts.map(({resumes}) => resumes)).toEqual([1]);
        uninstall();
        expect([contexts[0].closes, feature.player]).toEqual([1, undefined]);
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
