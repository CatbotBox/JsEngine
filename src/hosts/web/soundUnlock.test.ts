import {AUDIO_CHANNEL_NAME, AUDIO_OPCODES, LOOPING, NOT_LOOPING} from "../../engine/audio/audioCommands";
import {scopedChannelName} from "../../engine/hostCommands/hostCommandScopeNames";
import {capturedConsole} from "../../engine/testing/consoleCapture";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {audioBatch, audioRecord, FakeAudioContext, settled} from "../../engine/testing/webAudioFakes";
import {closeUnclaimedAudioContext, watchEarlyClick} from "./earlyPageStart";
import type {GamepadSource} from "./gamepadSource";
import {GAMEPAD_WATCH_INTERVAL_MS, watchPlayerInput} from "./playerInputWatch";
import type {PlayerInputWindow} from "./playerInputWatch";
import {audioContextClassOf, EarlyStartPage} from "./testing/earlyStartPage";
import {connectedPage} from "./testing/fakeWorldWorker";
import {createBrowserAudioContext, createWebAudioPageFeature} from "./webAudioPageFeature";

const CLIP = 1;
const CLIP_BYTES = 4;
const MUSIC_VOICE = 1;
const STOPPED_MUSIC_VOICE = 2;
const FIRST_EFFECT_VOICE = 3;
const LATER_EFFECT_VOICE = 9;
const EFFECTS = 5;
const BUFFER = {duration: 1};
const SCOPE = "1";
const REPLACED_GLOBALS = ["window", "AudioContext"] as const;
const LISTENED_EVENTS = ["keydown", "pointerdown", "pointerup", "touchend"];

class GuardedAudioContext extends FakeAudioContext {
    public allowed = false;
    private readonly waiting: (() => void)[] = [];

    public override resume(): Promise<void> {
        this.resumes++;
        const resumed = new Promise<void>(done => this.waiting.push(done));
        if (this.allowed) {
            this.state = "running";
            for (const done of this.waiting.splice(0)) done();
        }
        return resumed;
    }
}

class PlayedWindow implements PlayerInputWindow {
    public pads: (GamepadSource | null)[] = [];
    public focused = true;
    public readonly navigator = {getGamepads: () => this.pads};
    public readonly document = {hasFocus: () => this.focused};
    public readonly listeners = new Map<string, () => void>();
    public readonly intervals = new Map<number, () => void>();
    public intervalMs = 0;

    public addEventListener(type: string, listener: () => void): void {
        this.listeners.set(type, listener);
    }

    public removeEventListener(type: string): void {
        this.listeners.delete(type);
    }

    public setInterval(callback: () => void, intervalMs: number): number {
        this.intervalMs = intervalMs;
        this.intervals.set(1, callback);
        return 1;
    }

    public clearInterval(handle: number): void {
        this.intervals.delete(handle);
    }

    public poll(): void {
        for (const callback of this.intervals.values()) callback();
    }
}

function pad(pressed: boolean): GamepadSource {
    return {index: 0, id: "pad", mapping: "standard", connected: true, axes: [], buttons: [{pressed, value: Number(pressed)}]};
}

function voice(id: number, loop: number): number[] {
    return audioRecord(AUDIO_OPCODES.play, id, CLIP, 0, 1, 0, 1, loop);
}

async function startedPage(allowed: boolean) {
    const context = new GuardedAudioContext(), view = new PlayedWindow();
    context.allowed = allowed;
    const feature = createWebAudioPageFeature(() => context, onInput => watchPlayerInput(view, onInput));
    feature.unlockOnceAllowed();
    await settled();
    const {worker, page} = connectedPage();
    feature.install({container: {} as HTMLElement, page});
    const play = (...records: (readonly number[])[]): void => worker.emit({type: "hostCommands", ...audioBatch(records, [new ArrayBuffer(CLIP_BYTES)])});
    play(audioRecord(AUDIO_OPCODES.loadClip, CLIP, 0));
    context.decodes[0].resolve(BUFFER);
    await settled();
    return {context, view, play};
}

describe("the sound of an autostarted page", () => {
    test("is unlocked at the start where the browser allows it, and nothing keeps listening", async () => {
        const {context, view, play} = await startedPage(true);
        expect([context.resumes, view.listeners.size, view.intervals.size]).toEqual([1, 0, 0]);
        play(voice(FIRST_EFFECT_VOICE, NOT_LOOPING));
        expect(context.sources.length).toBe(1);
    });

    test("refused at the start, is tried again on every input until one is accepted, then stops listening", async () => {
        const {context, view} = await startedPage(false);
        expect([...view.listeners.keys()]).toEqual(LISTENED_EVENTS);
        view.listeners.get("pointerdown")!();
        await settled();
        expect([context.resumes, view.listeners.size]).toEqual([2, LISTENED_EVENTS.length]);
        context.allowed = true;
        view.listeners.get("keydown")!();
        await settled();
        expect([context.resumes, context.state, view.listeners.size, view.intervals.size]).toEqual([3, "running", 0, 0]);
    });

    test("a pressed gamepad button unlocks it, while the page has focus", async () => {
        const {context, view} = await startedPage(false);
        context.allowed = true;
        view.pads = [null, pad(false)];
        view.poll();
        view.pads = [null, pad(true)];
        view.focused = false;
        view.poll();
        expect([context.resumes, view.intervalMs]).toEqual([1, GAMEPAD_WATCH_INTERVAL_MS]);
        view.focused = true;
        view.poll();
        await settled();
        expect([context.state, view.listeners.size, view.intervals.size]).toEqual(["running", 0, 0]);
    });

    test("effects asked for while locked are dropped; the music still wanted starts at the unlock, and later effects play", async () => {
        const {context, view, play} = await startedPage(false);
        play(voice(MUSIC_VOICE, LOOPING), voice(STOPPED_MUSIC_VOICE, LOOPING), audioRecord(AUDIO_OPCODES.stop, STOPPED_MUSIC_VOICE));
        for (let effect = 0; effect < EFFECTS; effect++) play(voice(FIRST_EFFECT_VOICE + effect, NOT_LOOPING));
        expect(context.sources.length).toBe(0);
        context.allowed = true;
        view.listeners.get("keydown")!();
        await settled();
        expect(context.sources.map(source => [source.loop, source.starts])).toEqual([[true, 1]]);
        play(voice(LATER_EFFECT_VOICE, NOT_LOOPING));
        expect(context.sources.length).toBe(2);
    });

    test("a loop turned off while locked does not play at the unlock, and one whose clip decodes later starts then", async () => {
        const {context, view, play} = await startedPage(false);
        const lateClip = CLIP + 1;
        play(voice(MUSIC_VOICE, LOOPING), audioRecord(AUDIO_OPCODES.update, MUSIC_VOICE, 0, 1, 0, 1, NOT_LOOPING));
        play(audioRecord(AUDIO_OPCODES.loadClip, lateClip, 0), audioRecord(AUDIO_OPCODES.play, STOPPED_MUSIC_VOICE, lateClip, 0, 1, 0, 1, LOOPING));
        context.allowed = true;
        view.listeners.get("keydown")!();
        await settled();
        expect(context.sources.length).toBe(0);
        context.decodes[1].resolve(BUFFER);
        await settled();
        expect(context.sources.map(source => source.starts)).toEqual([1]);
    });

    test("a game that suspended its sound while locked stays suspended after the unlock", async () => {
        const {context, view, play} = await startedPage(false);
        play(audioRecord(AUDIO_OPCODES.suspend));
        expect(context.suspends).toBe(0);
        context.allowed = true;
        view.listeners.get("keydown")!();
        await settled();
        expect([context.suspends, context.state, view.listeners.size]).toEqual([1, "suspended", 0]);
        play(audioRecord(AUDIO_OPCODES.resume));
        expect(context.state).toBe("running");
    });
});

describe("the sound of a page whose play button was tapped before its bundle ran", () => {
    const savedGlobals = new Map<string, PropertyDescriptor | undefined>();

    function tappedPage(createContext: () => GuardedAudioContext) {
        const tapped = new EarlyStartPage(), view = new PlayedWindow(), contexts: GuardedAudioContext[] = [];
        tapped.AudioContext = audioContextClassOf(() => {
            const context = createContext();
            contexts.push(context);
            return context;
        });
        const globals = {window: tapped, AudioContext: tapped.AudioContext};
        for (const name of REPLACED_GLOBALS) Object.defineProperty(globalThis, name, {value: globals[name], configurable: true, writable: true});
        watchEarlyClick(tapped);
        tapped.tapPlay();
        const start = async () => {
            const feature = createWebAudioPageFeature(createBrowserAudioContext, onInput => watchPlayerInput(view, onInput));
            feature.unlockOnceAllowed();
            closeUnclaimedAudioContext(tapped);
            const {worker, page} = connectedPage();
            const uninstall = feature.install({container: {} as HTMLElement, page});
            await settled();
            return {worker, uninstall};
        };
        return {view, contexts, start};
    }

    function guardedContext(allowed: boolean): GuardedAudioContext {
        const context = new GuardedAudioContext();
        context.allowed = allowed;
        return context;
    }

    beforeEach(() => {
        for (const name of REPLACED_GLOBALS) savedGlobals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    });

    afterEach(() => {
        for (const [name, saved] of savedGlobals) {
            if (saved === undefined) delete (globalThis as Record<string, unknown>)[name];
            else Object.defineProperty(globalThis, name, saved);
        }
    });

    test("plays through the context the tap resumed, and nothing keeps listening", async () => {
        const {view, contexts, start} = tappedPage(() => guardedContext(true));
        const {uninstall} = await start();
        expect([contexts.length, contexts[0].state, contexts[0].closes, view.listeners.size, view.intervals.size]).toEqual([1, "running", 0, 0, 0]);
        uninstall();
        expect(contexts[0].closes).toBe(1);
    });

    test("gives a scope a context of its own", async () => {
        const {contexts, start} = tappedPage(() => guardedContext(true));
        const {worker} = await start();
        worker.emit({type: "hostCommands", ...audioBatch([audioRecord(AUDIO_OPCODES.stopAll)]), channels: [scopedChannelName(AUDIO_CHANNEL_NAME, SCOPE)]});
        await settled();
        expect(contexts.map(({gains}) => gains.length)).toEqual([1, 1]);
    });

    test("comes on with the player's next input when the tap's context is still suspended", async () => {
        const {view, contexts, start} = tappedPage(() => guardedContext(false));
        await start();
        expect([contexts.length, [...view.listeners.keys()]]).toEqual([1, LISTENED_EVENTS]);
        contexts[0].allowed = true;
        view.listeners.get("pointerdown")!();
        await settled();
        expect([contexts[0].state, view.listeners.size, view.intervals.size]).toEqual(["running", 0, 0]);
    });

    test("comes on with the player's next input when every resume so far was rejected", async () => {
        const {view, contexts, start} = tappedPage(() => {
            const context = guardedContext(false), resume = context.resume.bind(context);
            context.resume = () => context.allowed ? resume() : Promise.reject(new Error("not allowed"));
            return context;
        });
        await start();
        expect([contexts[0].state, view.listeners.size]).toEqual(["suspended", LISTENED_EVENTS.length]);
        contexts[0].allowed = true;
        view.listeners.get("keydown")!();
        await settled();
        expect([contexts[0].state, view.listeners.size]).toEqual(["running", 0]);
    });

    test("stays silent with one warning when the browser's AudioContext throws", async () => {
        const {view, start} = tappedPage(() => {
            throw new Error("no audio device");
        });
        const {warnings} = await capturedConsole(async () => void await start());
        expect([warnings.length, view.listeners.size]).toEqual([1, 0]);
    });
});
