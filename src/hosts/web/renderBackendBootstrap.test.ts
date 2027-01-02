import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {settled} from "../../engine/testing/webAudioFakes";
import {closeUnclaimedAudioContext, takeEarlyClick} from "./earlyPageStart";
import type {FileVersions} from "./fileVersions";
import {chooseRenderBackend, gpuFallbackWarning, loadRenderBackendScript, pageDefaultRenderBackend, webGpuUsable} from "./renderBackendBootstrap";
import type {OffscreenTransferCanvas, WebGpuAdapter, WebGpuNavigator} from "./renderBackendBootstrap";
import {EarlyStartPage} from "./testing/earlyStartPage";
import {FakeDomTarget} from "./testing/fakeDomTarget";

const TRANSFERABLE_CANVAS: OffscreenTransferCanvas = {transferControlToOffscreen: () => undefined};
const OLD_CANVAS: OffscreenTransferCanvas = {};
const SCRIPTS = {cells: "cells.js", pixels: "pixels.js", gpu: "gpu.js"};
const REPLACED_GLOBALS = ["document", "location", "navigator", "HTMLCanvasElement", "AudioContext", "addEventListener", "removeEventListener", "jsengineIsolationSettled"] as const;

function fail(): never {
    throw new Error("blocked");
}

function navigatorWith(requestAdapter: () => Promise<WebGpuAdapter | null>): WebGpuNavigator {
    return {gpu: {requestAdapter}};
}

describe("chooseRenderBackend", () => {
    test("cells and pixels requests are taken as they are", () => {
        expect(chooseRenderBackend("cells", {gpuScript: true, webGpuUsable: true})).toEqual({backend: "cells"});
        expect(chooseRenderBackend("pixels", {gpuScript: false, webGpuUsable: false})).toEqual({backend: "pixels"});
    });

    test("gpu is chosen only when the page has a gpu script and WebGPU is usable; otherwise pixels, with a reason", () => {
        expect(chooseRenderBackend("gpu", {gpuScript: true, webGpuUsable: true})).toEqual({backend: "gpu"});
        const noScript = chooseRenderBackend("gpu", {gpuScript: false, webGpuUsable: true});
        const unusable = chooseRenderBackend("gpu", {gpuScript: true, webGpuUsable: false});
        expect([noScript.backend, unusable.backend]).toEqual(["pixels", "pixels"]);
        expect(noScript.fallbackReason).toBeDefined();
        expect(unusable.fallbackReason).toBeDefined();
        expect(noScript.fallbackReason).not.toBe(unusable.fallbackReason);
        expect(gpuFallbackWarning(unusable.fallbackReason!).includes("?backend=pixels")).toBe(true);
    });
});

describe("webGpuUsable", () => {
    const CASES: [proves: string, navigator: WebGpuNavigator, canvas: OffscreenTransferCanvas, usable: boolean][] = [
        ["an adapter and a canvas that transfers to an OffscreenCanvas are usable", navigatorWith(async () => ({})), TRANSFERABLE_CANVAS, true],
        ["a hardware adapter that says so is usable", navigatorWith(async () => ({info: {isFallbackAdapter: false}})), TRANSFERABLE_CANVAS, true],
        ["a software fallback adapter named in its info is not", navigatorWith(async () => ({info: {isFallbackAdapter: true}})), TRANSFERABLE_CANVAS, false],
        ["a software fallback adapter named on the adapter itself is not", navigatorWith(async () => ({isFallbackAdapter: true})), TRANSFERABLE_CANVAS, false],
        ["a browser without navigator.gpu is not", {}, TRANSFERABLE_CANVAS, false],
        ["a browser without an adapter is not", navigatorWith(async () => null), TRANSFERABLE_CANVAS, false],
        ["a canvas that does not transfer is not", navigatorWith(async () => ({})), OLD_CANVAS, false],
        ["an adapter request that throws is not, without an error", navigatorWith(fail), TRANSFERABLE_CANVAS, false],
        ["an adapter request that rejects is not, without an error", navigatorWith(async () => fail()), TRANSFERABLE_CANVAS, false],
        ["a navigator.gpu that throws is not, without an error", Object.defineProperty({}, "gpu", {get: fail}), TRANSFERABLE_CANVAS, false],
    ];
    for (const [proves, navigator, canvas, usable] of CASES) test(proves, async () => expect(await webGpuUsable(navigator, canvas)).toBe(usable));
});

describe("pageDefaultRenderBackend", () => {
    test("reads a known backend from the page element and ignores anything else", () => {
        const pageDeclaring = (defaultBackend?: string) => ({documentElement: {dataset: {defaultBackend}}});
        expect(pageDefaultRenderBackend(pageDeclaring("pixels"))).toBe("pixels");
        expect(pageDefaultRenderBackend(pageDeclaring("vector"))).toBeUndefined();
        expect(pageDefaultRenderBackend(pageDeclaring())).toBeUndefined();
    });
});

describe("loadRenderBackendScript", () => {
    const savedGlobals = new Map<string, PropertyDescriptor | undefined>();

    interface FakeElement {
        readonly tag: string;
        readonly listeners: FakeDomTarget;
        src?: string;
        id?: string;
        className?: string;
        textContent?: string;
    }

    function fakeElement(tag: string): FakeElement {
        const listeners = new FakeDomTarget();
        return Object.assign({tag, listeners}, {addEventListener: listeners.addEventListener.bind(listeners)});
    }

    function bootstrapped(search: string, fileVersions?: FileVersions, jsengineIsolationSettled?: Promise<void>) {
        const page = new EarlyStartPage(), loaded: string[] = [], appended: FakeElement[] = [], removed: string[] = [];
        const elements: Readonly<Record<string, object>> = {
            play: {remove: () => removed.push("play")},
            ...(fileVersions === undefined ? {} : {"file-versions": {textContent: JSON.stringify(fileVersions)}}),
        };
        let answerAdapter: (adapter: WebGpuAdapter) => void = () => undefined;
        const globals = {
            document: {
                documentElement: {dataset: {}},
                getElementById: (id: string) => elements[id] ?? null,
                createElement: fakeElement,
                body: {
                    append: (element: FakeElement) => {
                        appended.push(element);
                        if (element.src !== undefined) loaded.push(element.src);
                    },
                },
            },
            location: {search},
            navigator: navigatorWith(() => new Promise(answer => answerAdapter = answer)),
            HTMLCanvasElement: {prototype: TRANSFERABLE_CANVAS},
            AudioContext: undefined,
            addEventListener: page.addEventListener.bind(page),
            removeEventListener: page.removeEventListener.bind(page),
            jsengineIsolationSettled,
        };
        for (const name of REPLACED_GLOBALS) Object.defineProperty(globalThis, name, {value: globals[name], configurable: true, writable: true});
        loadRenderBackendScript(SCRIPTS);
        return {page, loaded, appended, removed, answerAdapter: () => answerAdapter({})};
    }

    beforeEach(() => {
        for (const name of REPLACED_GLOBALS) savedGlobals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    });

    afterEach(() => {
        closeUnclaimedAudioContext(globalThis);
        for (const [name, saved] of savedGlobals) {
            if (saved === undefined) delete (globalThis as Record<string, unknown>)[name];
            else Object.defineProperty(globalThis, name, saved);
        }
    });

    test("remembers a tap while the adapter is awaited", async () => {
        const {page, loaded, answerAdapter} = bootstrapped("?backend=gpu&autostart=0");
        page.tapPlay();
        expect(loaded).toEqual([]);
        answerAdapter();
        await settled();
        expect([loaded, takeEarlyClick(globalThis)]).toEqual([[SCRIPTS.gpu], true]);
    });

    test("remembers a tap while the page bundle downloads, on every backend", async () => {
        for (const backend of ["cells", "pixels", "gpu"] as const) {
            const {page, loaded, answerAdapter} = bootstrapped(`?backend=${backend}&autostart=0`);
            answerAdapter();
            await settled();
            expect(loaded).toEqual([SCRIPTS[backend]]);
            page.tapPlay();
            expect(takeEarlyClick(globalThis)).toBe(true);
        }
    });

    test("asks for no page bundle until the page knows whether it is going to reload", async () => {
        let settle = (): void => undefined;
        const {loaded} = bootstrapped("?backend=pixels", undefined, new Promise<void>(done => settle = done));
        await settled();
        expect(loaded).toEqual([]);
        settle();
        await settled();
        expect(loaded).toEqual([SCRIPTS.pixels]);
    });

    test("loads a page without a play button, whose taps mean nothing", () => {
        const {page, loaded} = bootstrapped("?backend=pixels&autostart=0");
        page.tapElsewhere();
        expect([loaded, takeEarlyClick(globalThis)]).toEqual([[SCRIPTS.pixels], false]);
    });

    test("asks for the page bundle by its version when the page lists one", () => {
        expect(bootstrapped("?backend=pixels", {[SCRIPTS.pixels]: "p1", [SCRIPTS.gpu]: "g1"}).loaded).toEqual([`${SCRIPTS.pixels}?v=p1`]);
        expect(bootstrapped("?backend=cells", {[SCRIPTS.pixels]: "p1"}).loaded).toEqual([SCRIPTS.cells]);
    });

    test("a page bundle that cannot be loaded leaves an error on the page in place of the play button", () => {
        const {appended, removed} = bootstrapped("?backend=pixels"), [script] = appended;
        expect([appended.length, removed]).toEqual([1, []]);
        script.listeners.dispatch("error");
        const {id, className, textContent} = appended[1];
        expect([removed, id, className, textContent]).toEqual([["play"], "status", "error", "The game could not be loaded. Reload the page."]);
    });

    test("listens for no tap on a page that starts by itself", () => {
        const {page, loaded} = bootstrapped("");
        expect([loaded, page.clickListeners]).toEqual([[SCRIPTS.cells], 0]);
        expect(bootstrapped("?autostart=0").page.clickListeners).toBe(1);
    });
});
