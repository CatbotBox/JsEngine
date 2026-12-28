import type {PixelFrame} from "../../backends/pixels/pixelFrame";
import {PAGE_AUTOSTARTS} from "../../engine/project/pageAutostart";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {capturedConsole} from "../../engine/testing/consoleCapture";
import {FakeAudioContext} from "../../engine/testing/webAudioFakes";
import {claimEarlyAudioContext, watchEarlyClick} from "./earlyPageStart";
import {FIRST_FRAME_EVENT} from "./firstFrameSignal";
import {GPU_DEVICE_LOST_NOTICE_KEY} from "./gpuDeviceLostReload";
import {offscreenCanvas} from "./offscreenCanvasTestFixtures";
import type {PageHostFeature} from "./pageHostFeature";
import type {LaunchKeyElement} from "./pageLaunchKey";
import {audioContextClassOf, EarlyStartPage} from "./testing/earlyStartPage";
import {FakeAnimationFrames} from "./testing/fakeAnimationFrames";
import {FakeDomTarget} from "./testing/fakeDomTarget";
import {FakeWorldWorker} from "./testing/fakeWorldWorker";
import {memoryStorage} from "./testing/memoryStorage";
import {startWorldPage} from "./worldPage";
import type {PageDisplay} from "./worldPage";
import {NO_NEW_FRAME_WAIT_MS, SETTLED_FRAME_COUNT} from "./worldWorkerPage";
import {PIXEL_SURFACE, pixelFrame} from "./worldWorkerTestFixtures";

const GPU_WORKER = "rock-gpu.worker.js";
const PIXELS_WORKER = "rock-pixels.worker.js";
const LOST = "the WebGPU device was lost";
const KEY = "a-key";
const NOTHING_STORED = {};
const FRAMES = 20;
const FRAME_MS = 50;
const BLACK_PIXEL = [0, 0, 0, 255];
const RED_PIXEL = [200, 0, 0, 255];
const REPLACED_GLOBALS = ["window", "document", "location", "sessionStorage", "Worker"] as const;

class PageElement extends FakeDomTarget {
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
}

class PageWorker extends FakeWorldWorker {
    public constructor(public readonly url: string) {
        super();
        page.workers.push(this);
    }
}

class RockPage extends EarlyStartPage {
    public readonly audioContexts: FakeAudioContext[] = [];
    public readonly claimedContexts: unknown[] = [];
    public claimsSound = false;
    public readonly workers: PageWorker[] = [];
    public readonly displays: {readonly errors: string[], focuses: number, disposed: boolean}[] = [];
    public readonly signals: string[] = [];
    public readonly replacedBy: string[] = [];
    public readonly unlocks: string[] = [];
    public readonly dataset: {firstFrame?: string, autostart?: string} = {};
    public readonly elements = {play: new PageElement(), terminal: new PageElement(), "focus-hint": new PageElement(), "file-versions": {textContent: null as string | null}};
    public keyOrNull: string | null = null;
    public readonly document = {documentElement: {dataset: this.dataset}, activeElement: null, hasFocus: () => true, querySelector: () => this.keyElementOrNull(), getElementById: (id: keyof RockPage["elements"]) => this.elements[id]};
    public readonly stored = new Map<string, string>();
    public canvasPixels: readonly number[] = [...BLACK_PIXEL, ...RED_PIXEL];
    public readonly sessionStorage = memoryStorage(this.stored);
    private readonly animationFrames = new FakeAnimationFrames();
    private nowMs = 0;

    public constructor(public readonly search: string, autostart?: string) {
        super();
        this.dataset.autostart = autostart;
        this.AudioContext = audioContextClassOf(() => {
            const context = new FakeAudioContext();
            this.audioContexts.push(context);
            return context;
        });
    }

    public get location() {
        return {pathname: "/rock/", search: this.search, hash: "", href: "https://example.test/rock/", replace: (url: string) => void this.replacedBy.push(url)};
    }

    private keyElementOrNull(): LaunchKeyElement | null {
        const key = this.keyOrNull;
        return key === null ? null : {getAttribute: () => key, remove: () => this.keyOrNull = null};
    }

    public dispatchEvent(event: Event): void {
        this.signals.push(event.type);
    }

    public requestAnimationFrame(callback: (timestampMs: number) => void): number {
        return this.animationFrames.requestAnimationFrame(callback);
    }

    public cancelAnimationFrame(handle: number): void {
        this.animationFrames.cancelAnimationFrame(handle);
    }

    public drawFrames(): void {
        for (let frame = 0; frame < FRAMES; frame++) this.animationFrames.refresh(this.nowMs += FRAME_MS);
    }
}

function nothingEarly(): void {
}

function tappedEarly(tapped: RockPage): void {
    watchEarlyClick(tapped);
    tapped.tapPlay();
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
    for (let frame = 0; frame < count; frame++) worker.emit({type: "pixelFrame", frame: pixelFrame(2, 1)});
}

function openOnPixels(): RockPage {
    const opened = open("?backend=gpu&autostart=1");
    opened.workers[0].emit({type: "gpuUnavailable", message: LOST});
    return opened;
}

function open(search: string, stored: Readonly<Record<string, string>> = {}, keyOrNull: string | null = null, autostart?: string, beforePageBundle: (page: RockPage) => void = nothingEarly): RockPage {
    page = new RockPage(search, autostart);
    page.keyOrNull = keyOrNull;
    for (const [key, value] of Object.entries(stored)) page.stored.set(key, value);
    const globals = {window: page, document: page.document, location: page.location, sessionStorage: page.sessionStorage, Worker: PageWorker};
    for (const name of REPLACED_GLOBALS) Object.defineProperty(globalThis, name, {value: globals[name], configurable: true, writable: true});
    beforePageBundle(page);
    const unlocked = (how: string): void => {
        page.unlocks.push(how);
        if (page.claimsSound) page.claimedContexts.push(claimEarlyAudioContext(page));
    };
    const sound: PageHostFeature = {unlock: () => unlocked("clicked"), unlockOnceAllowed: () => unlocked("onceAllowed"), install: () => () => undefined};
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
    test("starts at once, drops the play button and the focus hint, unlocks sound once allowed and focuses the game whenever its page is focused later", () => {
        const {workers, elements, unlocks, displays} = open("?backend=gpu&autostart=1");
        expect(workers.map(({url}) => url)).toEqual([GPU_WORKER]);
        expect([elements.play.removed, elements["focus-hint"].removed, elements.play.focuses, unlocks]).toEqual([true, true, 0, ["onceAllowed"]]);
        expect(displays[0].focuses).toBe(0);
        page.dispatch("focus");
        expect(displays[0].focuses).toBe(1);
    });

    test("without the parameter it waits for the click, keeps the hint and never follows the page's focus", () => {
        const {workers, elements, unlocks, displays} = open("?backend=gpu");
        expect([workers.length, elements.play.removed, elements.play.focuses]).toEqual([0, false, 1]);
        elements.play.dispatch("click");
        expect([workers.length, elements.play.removed, elements["focus-hint"].removed, unlocks]).toEqual([1, true, false, ["clicked"]]);
        page.dispatch("focus");
        expect(displays[0].focuses).toBe(0);
    });
});

describe("a world page whose play button was tapped before its bundle ran", () => {
    test("starts at once and only once, with its key, keeps the hint and does not follow the page's focus", () => {
        const {workers, elements, unlocks, displays, clickListeners} = open("?backend=gpu", NOTHING_STORED, KEY, undefined, tappedEarly);
        page.tapPlay();
        elements.play.dispatch("click");
        expect([workers.map(({url}) => url), keysGivenTo(workers), clickListeners]).toEqual([[GPU_WORKER], [KEY], 0]);
        expect([elements.play.removed, elements.play.focuses, elements["focus-hint"].removed, unlocks]).toEqual([true, 0, false, ["onceAllowed"]]);
        page.dispatch("focus");
        expect(displays[0].focuses).toBe(0);
    });

    test("starts once for two early taps", () => {
        const {workers, audioContexts} = open("?backend=gpu", NOTHING_STORED, null, undefined, tapped => {
            tappedEarly(tapped);
            tapped.tapPlay();
        });
        expect([workers.length, audioContexts.length]).toEqual([1, 1]);
    });

    test("waits for a click when it was watched but not tapped, and unlocks sound as any click does", () => {
        const {workers, elements, unlocks, audioContexts, clickListeners} = open("?backend=gpu", NOTHING_STORED, null, undefined, watchEarlyClick);
        expect([workers.length, clickListeners]).toEqual([0, 0]);
        elements.play.dispatch("click");
        expect([workers.length, unlocks, audioContexts.length]).toEqual([1, ["clicked"], 0]);
    });

    test("closes the tap's audio context in a game without sound", () => {
        expect(open("?backend=gpu", NOTHING_STORED, null, undefined, tappedEarly).audioContexts.map(({closes}) => closes)).toEqual([1]);
    });

    test("leaves the tap's audio context open to the sound that claims it", () => {
        const {audioContexts, claimedContexts} = open("?backend=gpu", NOTHING_STORED, null, undefined, tapped => {
            tapped.claimsSound = true;
            tappedEarly(tapped);
        });
        expect(claimedContexts.map(context => context === audioContexts[0])).toEqual([true]);
        expect(audioContexts.map(({closes}) => closes)).toEqual([0]);
    });

    test("warns on the console that its last gpu device was lost", async () => void await capturedConsole(({warnings}) => {
        const {elements} = open("?backend=pixels", {[GPU_DEVICE_LOST_NOTICE_KEY]: LOST}, null, undefined, tappedEarly);
        expect([warnings, elements.play.notices]).toEqual([[LOST], []]);
    }));
});

describe("a world page that says it starts by itself", () => {
    test("starts at once with the key its server gave it", () => {
        const {workers, elements} = open("?backend=gpu", NOTHING_STORED, KEY, PAGE_AUTOSTARTS);
        expect([elements.play.removed, keysGivenTo(workers)]).toEqual([true, [KEY]]);
    });

    test("waits for the click of a window that gives it the key later", () => {
        const {workers, elements} = open("?backend=gpu&autostart=0", NOTHING_STORED, null, PAGE_AUTOSTARTS);
        expect(workers.length).toBe(0);
        page.keyOrNull = KEY;
        elements.play.dispatch("click");
        expect(keysGivenTo(workers)).toEqual([KEY]);
    });
});

describe("the first frame of a world page", () => {
    test("is signalled once, only when the game is ready and its canvas is not blank", () => {
        const {workers, signals, dataset} = open("?autostart=1");
        page.drawFrames();
        expect(signals).toEqual([]);
        page.canvasPixels = [...BLACK_PIXEL, ...BLACK_PIXEL];
        workers[0].emit({type: "ready"});
        page.drawFrames();
        expect([signals, dataset.firstFrame]).toEqual([[], undefined]);
        page.canvasPixels = [...BLACK_PIXEL, ...RED_PIXEL];
        page.drawFrames();
        page.drawFrames();
        expect([signals, dataset.firstFrame]).toEqual([[FIRST_FRAME_EVENT], "shown"]);
    });

    test("is never signalled for a gpu start that fails, and once for the pixels start after it, which says why on the console", async () => void await capturedConsole(({warnings}) => {
        const {workers, signals, displays, unlocks} = open("?backend=gpu&autostart=1");
        workers[0].emit({type: "screenUnit", pixelsPerScreenUnitX: 8, pixelsPerScreenUnitY: 16});
        page.drawFrames();
        workers[0].emit({type: "gpuDeviceLost", message: LOST});
        page.drawFrames();
        expect([signals, workers.map(({url}) => url), displays[0].disposed]).toEqual([[], [GPU_WORKER, PIXELS_WORKER], true]);
        expect(warnings).toEqual([`Started with the pixels backend because ${LOST}`]);
        page.canvasPixels = [...BLACK_PIXEL, ...BLACK_PIXEL];
        showPixelFrames(workers[1], SETTLED_FRAME_COUNT);
        page.drawFrames();
        expect(signals).toEqual([]);
        page.canvasPixels = [...BLACK_PIXEL, ...RED_PIXEL];
        page.drawFrames();
        expect([signals, unlocks]).toEqual([[FIRST_FRAME_EVENT], ["onceAllowed", "onceAllowed"]]);
        page.dispatch("focus");
        expect(displays.map(({focuses}) => focuses)).toEqual([0, 1]);
    }));

    test("on pixels waits until enough frames have settled, or no new one comes for a while", async () => void await capturedConsole(async () => {
        const settling = openOnPixels();
        showPixelFrames(settling.workers[1], SETTLED_FRAME_COUNT - 1);
        settling.drawFrames();
        expect(settling.signals).toEqual([]);
        showPixelFrames(settling.workers[1], 1);
        settling.drawFrames();
        expect(settling.signals).toEqual([FIRST_FRAME_EVENT]);
        const still = openOnPixels();
        showPixelFrames(still.workers[1], 1);
        still.drawFrames();
        expect(still.signals).toEqual([]);
        await new Promise(done => setTimeout(done, NO_NEW_FRAME_WAIT_MS + FRAME_MS));
        still.drawFrames();
        expect(still.signals).toEqual([FIRST_FRAME_EVENT]);
    }));

    test("is not signalled after the game quits", () => {
        const {workers, signals} = open("?autostart=1");
        page.canvasPixels = [...BLACK_PIXEL, ...BLACK_PIXEL];
        workers[0].emit({type: "ready"});
        page.drawFrames();
        Object.assign(page, {close: () => undefined});
        workers[0].emit({type: "quit"});
        page.canvasPixels = [...BLACK_PIXEL, ...RED_PIXEL];
        page.drawFrames();
        expect(signals).toEqual([]);
    });
});

describe("an autostarted page whose gpu device is lost", () => {
    test("reloads on pixels with autostart=1 kept, and the reloaded page starts by itself, warning on the console only", async () => void await capturedConsole(({warnings}) => {
        const {workers, replacedBy, stored} = open("?backend=gpu&autostart=1&cols=80");
        workers[0].emit({type: "ready"});
        workers[0].emit({type: "gpuDeviceLost", message: LOST});
        expect(replacedBy).toEqual(["/rock/?backend=pixels&autostart=1&cols=80"]);
        expect(warnings.length).toBe(1);
        const reloaded = open("?backend=pixels&autostart=1&cols=80", Object.fromEntries(stored));
        expect([reloaded.workers.length, reloaded.elements.play.notices, warnings.length, reloaded.stored.has(GPU_DEVICE_LOST_NOTICE_KEY)]).toEqual([1, [], 2, false]);
    }));

    test("does not reload again when the page already asks for pixels, but shows the loss as an error", () => {
        const {workers, replacedBy, displays} = open("?backend=pixels&autostart=1");
        workers[0].emit({type: "ready"});
        workers[0].emit({type: "gpuDeviceLost", message: LOST});
        expect([replacedBy, displays[0].errors, workers[0].terminated]).toEqual([[], [`Could not start Rock: ${LOST}`], true]);
    });
});

describe("a page that lists the versions of its files", () => {
    test("asks for its worker by version, also for the one it falls back to, and tells each the version of the asset list", async () => void await capturedConsole(() => {
        const {workers} = open("?backend=gpu&autostart=1", NOTHING_STORED, null, undefined, ({elements}) => {
            elements["file-versions"].textContent = JSON.stringify({[GPU_WORKER]: "g1", [PIXELS_WORKER]: "p1", "jsengine.assets.json": "l1"});
        });
        workers[0].emit({type: "gpuUnavailable", message: LOST});
        expect(workers.map(({url}) => url)).toEqual([`${GPU_WORKER}?v=g1`, `${PIXELS_WORKER}?v=p1`]);
        expect(workers.map(({posted}) => (posted[0] as {readonly assetListVersion?: string}).assetListVersion)).toEqual(["l1", "l1"]);
    }));
});

function keysGivenTo(workers: readonly PageWorker[]): unknown[] {
    return workers.map(({posted}) => posted.map(message => (message as {readonly launchKey?: string}).launchKey).find(key => key !== undefined));
}

describe("a page that a server gave a key", () => {
    test("takes the key out as soon as it loads, before anybody starts it, and gives it to its world", () => {
        const {workers, elements} = open("?backend=gpu", NOTHING_STORED, KEY);
        expect([page.keyOrNull, workers.length]).toEqual([null, 0]);
        elements.play.dispatch("click");
        expect(keysGivenTo(workers)).toEqual([KEY]);
    });

    test("takes a key that comes after it loaded when it starts", () => {
        const {workers, elements} = open("?backend=gpu");
        page.keyOrNull = KEY;
        elements.play.dispatch("click");
        expect([page.keyOrNull, keysGivenTo(workers)]).toEqual([null, [KEY]]);
    });

    test("goes on with pixels in the same page when its gpu device is lost, so that it keeps the key a reload would lose", async () => void await capturedConsole(({warnings}) => {
        const {workers, replacedBy, displays} = open("?backend=gpu&autostart=1", NOTHING_STORED, KEY);
        workers[0].emit({type: "ready"});
        workers[0].emit({type: "gpuDeviceLost", message: LOST});
        expect([replacedBy, workers[0].terminated, displays[0].disposed, workers.map(({url}) => url)]).toEqual([[], true, true, [GPU_WORKER, PIXELS_WORKER]]);
        expect([keysGivenTo(workers), warnings]).toEqual([[KEY, KEY], [`Started with the pixels backend because ${LOST}`]]);
    }));
});
