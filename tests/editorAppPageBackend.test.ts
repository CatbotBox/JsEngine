import {afterEach, describe, expect, test} from "../src/engine/testing/harness";
import {RENDER_BACKEND_KINDS} from "../src/engine/rendering/renderBackend";
import type {RenderBackendKind} from "../src/engine/rendering/renderBackend";
import {ConsoleRecorder} from "../src/backends/gpu/testing/consoleRecorder";
import {nextTask} from "../src/engine/testing/promises";
import {gpuFallbackWarning, loadRenderBackendScript, WEBGPU_UNUSABLE_REASON} from "../src/hosts/web/renderBackendBootstrap";
import type {RenderBackendScripts} from "../src/hosts/web/renderBackendBootstrap";
import {FakeDomTarget} from "../src/hosts/web/testing/fakeDomTarget";
import type {ProjectTarget} from "../src/engine/project/projectTargets";
import {declaredTargetDefaults} from "../src/toolchain/project";
import {projectSlug, webBundleFile, webPageBundle} from "../src/toolchain/projectLayout";
import {editorAppFolder} from "../src/toolchain/projectSites";

const PAGE_GLOBALS = ["document", "location", "navigator", "HTMLCanvasElement", "addEventListener", "removeEventListener"] as const;
const GPU_BACKEND: RenderBackendKind = "gpu";
const PIXELS_BACKEND: RenderBackendKind = "pixels";
const CELLS_BACKEND: RenderBackendKind = "cells";
const EDITOR_APP_QUERY = "?project=demo%2F2d";
const PAGE_TARGETS: readonly ProjectTarget[] = ["web", "window"];
const TERMINAL_TARGET: ProjectTarget = "terminal";
const PAGE_PROTOCOL = "jsengine:";
const MODULE_SCRIPT_TYPE = "module";
const LOAD_EVENT = "load";
const AN_ADAPTER = {};
const NO_ADAPTER = null;

type WebGpuOrNone = {requestAdapter(): Promise<unknown>} | undefined;

enum CanvasTransfer {
    Supported,
    Missing,
}

class FakeScript {
    public type = "";
    public src = "";
    private readonly listeners = new Map<string, () => void>();

    public addEventListener(type: string, listener: () => void): void {
        this.listeners.set(type, listener);
    }

    public load(): void {
        this.listeners.get(LOAD_EVENT)?.();
    }
}

class FakeAppEditorPage {
    public readonly appended: FakeScript[] = [];
    public readonly dataset: {renderBackend?: string} = {};
    private readonly events = new FakeDomTarget();
    private readonly saved = PAGE_GLOBALS.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);

    public constructor(gpuOrNone: WebGpuOrNone, transfer: CanvasTransfer) {
        const canvasPrototype = transfer === CanvasTransfer.Supported ? {transferControlToOffscreen: () => undefined} : {};
        const page = {
            document: {documentElement: {dataset: this.dataset}, createElement: () => new FakeScript(), getElementById: () => null, body: {append: (script: FakeScript) => this.appended.push(script)}},
            location: {search: EDITOR_APP_QUERY, protocol: PAGE_PROTOCOL},
            navigator: gpuOrNone === undefined ? {} : {gpu: gpuOrNone},
            HTMLCanvasElement: {prototype: canvasPrototype},
            addEventListener: this.events.addEventListener.bind(this.events),
            removeEventListener: this.events.removeEventListener.bind(this.events),
        };
        for (const name of PAGE_GLOBALS) Object.defineProperty(globalThis, name, {value: page[name], configurable: true, writable: true});
    }

    public restore(): void {
        for (const [name, descriptor] of this.saved) {
            if (descriptor === undefined) delete (globalThis as Record<string, unknown>)[name];
            else Object.defineProperty(globalThis, name, descriptor);
        }
    }
}

function webGpuWith(adapter: unknown): WebGpuOrNone {
    return {requestAdapter: () => Promise.resolve(adapter)};
}

function editorAppScripts(): RenderBackendScripts {
    const slug = projectSlug(editorAppFolder());
    return Object.fromEntries(RENDER_BACKEND_KINDS.map(kind => [kind, webBundleFile(webPageBundle(slug, kind))])) as unknown as RenderBackendScripts;
}

let page: FakeAppEditorPage | undefined;
let recorder: ConsoleRecorder | undefined;

function openPage(gpuOrNone: WebGpuOrNone, transfer: CanvasTransfer = CanvasTransfer.Supported): FakeAppEditorPage {
    recorder = new ConsoleRecorder();
    return page = new FakeAppEditorPage(gpuOrNone, transfer);
}

async function loadedBackend(opened: FakeAppEditorPage): Promise<string | undefined> {
    loadRenderBackendScript(editorAppScripts(), {defaultBackend: GPU_BACKEND});
    await nextTask();
    opened.appended.forEach(script => script.load());
    return opened.dataset.renderBackend;
}

afterEach(() => {
    page?.restore();
    recorder?.detach();
    page = undefined;
    recorder = undefined;
});

describe("the app editor's backend", () => {
    test("its manifest opens it on gpu on the web and in a window, and on cells in the terminal", () => {
        expect(PAGE_TARGETS.map(target => declaredTargetDefaults(editorAppFolder(), target).backend)).toEqual([GPU_BACKEND, GPU_BACKEND]);
        expect(declaredTargetDefaults(editorAppFolder(), TERMINAL_TARGET).backend).toBe(CELLS_BACKEND);
    });
});

describe("the app editor page without WebGPU", () => {
    test("the app editor's generated page opened without a backend asks for gpu, so it loads its pixels script and warns when there is no navigator.gpu", async () => {
        const opened = openPage(undefined);
        await import("../src/editor/app/generated/main.web");
        await nextTask();
        expect(opened.appended.map(script => [script.type, script.src])).toEqual([[MODULE_SCRIPT_TYPE, editorAppScripts().pixels]]);
        opened.appended[0].load();
        expect(opened.dataset.renderBackend).toBe(PIXELS_BACKEND);
        expect(recorder!.warnings).toEqual([gpuFallbackWarning(WEBGPU_UNUSABLE_REASON)]);
    });

    test("its scripts fall back to pixels with the warning when there is no adapter or the canvas cannot transfer to an OffscreenCanvas", async () => {
        expect(await loadedBackend(openPage(webGpuWith(NO_ADAPTER)))).toBe(PIXELS_BACKEND);
        expect([page!.appended[0].src, recorder!.warnings]).toEqual([editorAppScripts().pixels, [gpuFallbackWarning(WEBGPU_UNUSABLE_REASON)]]);
        page!.restore();
        recorder!.detach();
        expect(await loadedBackend(openPage(webGpuWith(AN_ADAPTER), CanvasTransfer.Missing))).toBe(PIXELS_BACKEND);
        expect([page!.appended[0].src, recorder!.warnings]).toEqual([editorAppScripts().pixels, [gpuFallbackWarning(WEBGPU_UNUSABLE_REASON)]]);
    });

    test("with an adapter and a transferable canvas its gpu script loads without a warning", async () => {
        expect(await loadedBackend(openPage(webGpuWith(AN_ADAPTER)))).toBe(GPU_BACKEND);
        expect([page!.appended[0].src, recorder!.warnings]).toEqual([editorAppScripts().gpu, []]);
    });
});
