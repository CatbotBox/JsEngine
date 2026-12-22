import type {PixelFrame} from "../../backends/pixels/pixelFrame";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {capturedConsole} from "../../engine/testing/consoleCapture";
import {FIRST_FRAME_EVENT} from "./firstFrameSignal";
import {GPU_DEVICE_LOST_NOTICE_KEY} from "./gpuDeviceLostReload";
import {offscreenCanvas} from "./offscreenCanvasTestFixtures";
import type {PageHostFeature} from "./pageHostFeature";
import {startWorldPage} from "./worldPage";
import type {PageDisplay} from "./worldPage";
import {NO_NEW_FRAME_WAIT_MS, SETTLED_FRAME_COUNT} from "./worldWorkerPage";
import type {WorldToPageMessage} from "./worldWorkerProtocol";
import {PIXEL_SURFACE, pixelFrame} from "./worldWorkerTestFixtures";

const GPU_WORKER = "rock-gpu.worker.js";
const PIXELS_WORKER = "rock-pixels.worker.js";
const LOST = "the WebGPU device was lost";
const FRAMES = 20;
const FRAME_MS = 50;
const BLACK_PIXEL = [0, 0, 0, 255];
const RED_PIXEL = [200, 0, 0, 255];
const REPLACED_GLOBALS = ["window", "document", "location", "sessionStorage", "Worker"] as const;

type Listener = (event: unknown) => void;

class Target {
    public readonly listeners = new Map<string, Set<Listener>>();

    public addEventListener(type: string, listener: Listener): void {
        this.listeners.set(type, (this.listeners.get(type) ?? new Set()).add(listener));
    }

    public removeEventListener(type: string, listener: Listener): void {
        this.listeners.get(type)?.delete(listener);
    }

    public emit(type: string, event: unknown = {}): void {
        for (const listener of [...this.listeners.get(type) ?? []]) listener(event);
    }
}

class PageElement extends Target {
    public removed = false;
    public focuses = 0;
    public readonly notices: unknown[] = [];
    public readonly ownerDocument = {createElement: () => ({textContent: null})};

    public remove(): void {
        this.removed = true;
    }

    public focus(): void {
        this.focuses++;
    }

    public querySelector(): null {
        return null;
    }

    public insertBefore(node: unknown): void {
        this.notices.push(node);
    }

    public contains(): boolean {
        return false;
    }
}

class PageWorker extends Target {
    public terminated = false;

    public constructor(public readonly url: string) {
        super();
        page.workers.push(this);
    }

    public postMessage(): void {
    }

    public terminate(): void {
        this.terminated = true;
    }

    public say(message: WorldToPageMessage): void {
        this.emit("message", {data: message});
    }
}

class RockPage extends Target {
    public readonly workers: PageWorker[] = [];
    public readonly displays: {readonly errors: string[], focuses: number, disposed: boolean}[] = [];
    public readonly signals: string[] = [];
    public readonly replacedBy: string[] = [];
    public readonly unlocks: string[] = [];
    public readonly dataset: {firstFrame?: string} = {};
    public readonly elements = {play: new PageElement(), terminal: new PageElement(), "focus-hint": new PageElement()};
    public readonly document = {documentElement: {dataset: this.dataset}, activeElement: null, hasFocus: () => true, getElementById: (id: keyof RockPage["elements"]) => this.elements[id]};
    public readonly stored = new Map<string, string>();
    public canvasPixels: readonly number[] = [...BLACK_PIXEL, ...RED_PIXEL];
    private callbacks: ((timestampMs: number) => void)[] = [];
    private nowMs = 0;

    public constructor(public readonly search: string) {
        super();
    }

    public get location() {
        return {pathname: "/rock/", search: this.search, hash: "", href: "https://example.test/rock/", replace: (url: string) => void this.replacedBy.push(url)};
    }

    public get sessionStorage() {
        const stored = this.stored;
        return {getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value), removeItem: (key: string) => void stored.delete(key)};
    }

    public dispatchEvent(event: Event): void {
        this.signals.push(event.type);
    }

    public requestAnimationFrame(callback: (timestampMs: number) => void): number {
        return this.callbacks.push(callback);
    }

    public cancelAnimationFrame(): void {
        this.callbacks = [];
    }

    public drawFrames(): void {
        for (let frame = 0; frame < FRAMES; frame++) {
            this.nowMs += FRAME_MS;
            for (const callback of this.callbacks.splice(0)) callback(this.nowMs);
        }
    }
}

let page: RockPage;
const savedGlobals = new Map<string, PropertyDescriptor | undefined>();

function rockDisplay(gpu: boolean): PageDisplay {
    const shown = {errors: [] as string[], focuses: 0, disposed: false};
    page.displays.push(shown);
    const context = {drawImage: () => undefined, getImageData: () => ({data: page.canvasPixels})};
    const display = {
        canvas: {width: 2, height: 1, ownerDocument: {createElement: () => ({getContext: () => context})}},
        surfaceSize: () => PIXEL_SURFACE,
        onResize: () => () => undefined,
        showStatus: () => undefined,
        hideStatus: () => undefined,
        showError: (text: string) => shown.errors.push(text),
        focus: () => shown.focuses++,
        setCursor: () => undefined,
        dispose: () => shown.disposed = true,
    };
    return Object.assign(display, gpu ? {transferCanvas: offscreenCanvas, showScreenUnit: () => undefined} : {presentPixels: (_frame: PixelFrame, onPresented: () => void) => onPresented()}) as unknown as PageDisplay;
}

function showPixelFrames(worker: PageWorker, count: number): void {
    for (let frame = 0; frame < count; frame++) worker.say({type: "pixelFrame", frame: pixelFrame(2, 1)});
}

function openOnPixels(): RockPage {
    const opened = open("?backend=gpu&autostart=1");
    opened.workers[0].say({type: "gpuUnavailable", message: LOST});
    return opened;
}

function open(search: string, stored: Readonly<Record<string, string>> = {}): RockPage {
    page = new RockPage(search);
    for (const [key, value] of Object.entries(stored)) page.stored.set(key, value);
    const globals = {window: page, document: page.document, location: page.location, sessionStorage: page.sessionStorage, Worker: PageWorker};
    for (const name of REPLACED_GLOBALS) Object.defineProperty(globalThis, name, {value: globals[name], configurable: true, writable: true});
    const sound: PageHostFeature = {unlock: () => page.unlocks.push("clicked"), unlockOnceAllowed: () => page.unlocks.push("onceAllowed"), install: () => () => undefined};
    startWorldPage(GPU_WORKER, "Rock", () => rockDisplay(true), [sound], {workerUrl: PIXELS_WORKER, createDisplay: () => rockDisplay(false)});
    return page;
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

describe("a world page opened with ?autostart=1", () => {
    test("starts at once, drops the play button and the focus hint, and unlocks sound once allowed", () => {
        const {workers, elements, unlocks} = open("?backend=gpu&autostart=1");
        expect(workers.map(({url}) => url)).toEqual([GPU_WORKER]);
        expect([elements.play.removed, elements["focus-hint"].removed, elements.play.focuses, unlocks]).toEqual([true, true, 0, ["onceAllowed"]]);
    });

    test("without the parameter it waits for the click, keeps the hint and never follows the page's focus", () => {
        const {workers, elements, unlocks, displays} = open("?backend=gpu");
        expect([workers.length, elements.play.removed, elements.play.focuses]).toEqual([0, false, 1]);
        elements.play.emit("click");
        expect([workers.length, elements.play.removed, elements["focus-hint"].removed, unlocks]).toEqual([1, true, false, ["clicked"]]);
        page.emit("focus");
        expect(displays[0].focuses).toBe(0);
    });

    test("focuses the game whenever its page is focused later", () => {
        const {displays} = open("?autostart=1");
        expect(displays[0].focuses).toBe(0);
        page.emit("focus");
        expect(displays[0].focuses).toBe(1);
    });
});

describe("the first frame of a world page", () => {
    test("is signalled once, only when the game is ready and its canvas is not blank", () => {
        const {workers, signals, dataset} = open("?autostart=1");
        page.drawFrames();
        expect(signals).toEqual([]);
        page.canvasPixels = [...BLACK_PIXEL, ...BLACK_PIXEL];
        workers[0].say({type: "ready"});
        page.drawFrames();
        expect([signals, dataset.firstFrame]).toEqual([[], undefined]);
        page.canvasPixels = [...BLACK_PIXEL, ...RED_PIXEL];
        page.drawFrames();
        page.drawFrames();
        expect([signals, dataset.firstFrame]).toEqual([[FIRST_FRAME_EVENT], "shown"]);
    });

    test("is never signalled for a gpu start that fails, and once for the pixels start after it", () => capturedConsole(() => {
        const {workers, signals, displays, unlocks} = open("?backend=gpu&autostart=1");
        workers[0].say({type: "screenUnit", pixelsPerScreenUnitX: 8, pixelsPerScreenUnitY: 16});
        page.drawFrames();
        workers[0].say({type: "gpuDeviceLost", message: LOST});
        page.drawFrames();
        expect([signals, workers.map(({url}) => url), displays[0].disposed]).toEqual([[], [GPU_WORKER, PIXELS_WORKER], true]);
        page.canvasPixels = [...BLACK_PIXEL, ...BLACK_PIXEL];
        showPixelFrames(workers[1], SETTLED_FRAME_COUNT);
        page.drawFrames();
        expect(signals).toEqual([]);
        page.canvasPixels = [...BLACK_PIXEL, ...RED_PIXEL];
        page.drawFrames();
        expect([signals, unlocks]).toEqual([[FIRST_FRAME_EVENT], ["onceAllowed", "onceAllowed"]]);
        page.emit("focus");
        expect(displays.map(({focuses}) => focuses)).toEqual([0, 1]);
    }).then(() => undefined));

    test("on pixels waits until the first frames have settled, by their count", () => capturedConsole(() => {
        const {workers, signals} = openOnPixels();
        showPixelFrames(workers[1], SETTLED_FRAME_COUNT - 1);
        page.drawFrames();
        expect(signals).toEqual([]);
        showPixelFrames(workers[1], 1);
        page.drawFrames();
        expect(signals).toEqual([FIRST_FRAME_EVENT]);
    }).then(() => undefined));

    test("on pixels still comes when the game shows one frame and then nothing new", () => capturedConsole(async () => {
        const {workers, signals} = openOnPixels();
        showPixelFrames(workers[1], 1);
        page.drawFrames();
        expect(signals).toEqual([]);
        await new Promise(done => setTimeout(done, NO_NEW_FRAME_WAIT_MS + FRAME_MS));
        page.drawFrames();
        expect(signals).toEqual([FIRST_FRAME_EVENT]);
    }).then(() => undefined));

    test("is not signalled after the game quits", () => {
        const {workers, signals} = open("?autostart=1");
        page.canvasPixels = [...BLACK_PIXEL, ...BLACK_PIXEL];
        workers[0].say({type: "ready"});
        page.drawFrames();
        Object.assign(page, {close: () => undefined});
        workers[0].say({type: "quit"});
        page.canvasPixels = [...BLACK_PIXEL, ...RED_PIXEL];
        page.drawFrames();
        expect(signals).toEqual([]);
    });
});

describe("an autostarted page whose gpu device is lost", () => {
    test("reloads on pixels with autostart=1 kept, and the reloaded page starts by itself, warning on the console only", () => capturedConsole(({warnings}) => {
        const {workers, replacedBy, stored} = open("?backend=gpu&autostart=1&cols=80");
        workers[0].say({type: "ready"});
        workers[0].say({type: "gpuDeviceLost", message: LOST});
        expect(replacedBy).toEqual(["/rock/?backend=pixels&autostart=1&cols=80"]);
        expect(warnings.length).toBe(1);
        const reloaded = open("?backend=pixels&autostart=1&cols=80", Object.fromEntries(stored));
        expect([reloaded.workers.length, reloaded.elements.play.notices, warnings.length, reloaded.stored.has(GPU_DEVICE_LOST_NOTICE_KEY)]).toEqual([1, [], 2, false]);
    }).then(() => undefined));

    test("does not reload again when the page already asks for pixels, but shows the loss as an error", () => {
        const {workers, replacedBy, displays} = open("?backend=pixels&autostart=1");
        workers[0].say({type: "ready"});
        workers[0].say({type: "gpuDeviceLost", message: LOST});
        expect([replacedBy, displays[0].errors, workers[0].terminated]).toEqual([[], [`Could not start Rock: ${LOST}`], true]);
    });
});
