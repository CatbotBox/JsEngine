import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import {MemoryFileSource} from "../../engine/testing/memoryPlatform";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice} from "../../backends/gpu/testing/fakeGpuDevice";
import type {GpuEntryPoint} from "../../backends/gpu/gpuDeviceResource";
import {
    GPU_DEVICE_LOST_NOTICE_KEY,
    gpuDeviceLostNotice,
    gpuStartupFallbackNotice,
    reloadWithPixelsBackend,
    searchWithPixelsBackend,
    showGpuDeviceLostNotice,
    takeGpuDeviceLostNotice,
} from "./gpuDeviceLostReload";
import type {NoticeHost, NoticeParagraph, NoticeStorage, ReloadablePageLocation} from "./gpuDeviceLostReload";
import {GpuUnavailableError} from "./gpuUnavailableError";
import {requestGpuDevice, webGpuUnavailableMessage} from "./gpuWorldDevice";
import {offscreenCanvas, withOffscreenCanvasGlobal} from "./offscreenCanvasTestFixtures";
import type {GpuWorldDisplay} from "./worldDisplay";
import {connectWorldWorker} from "./worldWorkerPage";
import type {PageTransferable, WorldWorker} from "./worldWorkerPage";
import type {PageToWorldMessage, PixelSurfaceSize, WorldToPageMessage} from "./worldWorkerProtocol";
import {PageConnection} from "./worldWorkerPlatform";
import {FakeScope, nextTask, PIXEL_INIT, PIXEL_SURFACE} from "./worldWorkerTestFixtures";

const FORMAT: GPUTextureFormat = "bgra8unorm";
const NAME = "Editor";
const EDITOR_PATH = "/app/";
const EDITOR_SEARCH = "?backend=gpu&project=demo%2F2d&nested=demo%2Fswarm";
const EDITOR_HASH = "#scene";
const RELOADED_URL = "/app/?backend=pixels&project=demo%2F2d&nested=demo%2Fswarm#scene";
const DRIVER_RESET = "the driver was reset";
const LOST_MESSAGE = `the WebGPU device was lost (unknown): ${DRIVER_RESET}`;
const LOST_ON_PURPOSE: GPUDeviceLostReason = "destroyed";
const LOST_UNEXPECTEDLY: GPUDeviceLostReason = "unknown";
const START_BUTTON = {className: "start"};
const NO_ADAPTER_MESSAGE = webGpuUnavailableMessage("no WebGPU adapter is available");

class LosableGpuDevice extends FakeGpuDevice {
    public lose: (info: Pick<GPUDeviceLostInfo, "reason" | "message">) => void = () => undefined;
    public readonly lost = new Promise<Pick<GPUDeviceLostInfo, "reason" | "message">>(resolve => this.lose = resolve);

    public destroy(): void {
    }
}

class WebGpuContext extends FakeCanvasContext {
    public configure(): void {
    }

    public unconfigure(): void {
    }
}

class MemoryNoticeStorage implements NoticeStorage {
    public readonly items = new Map<string, string>();

    public getItem(key: string): string | null {
        return this.items.get(key) ?? null;
    }

    public setItem(key: string, value: string): void {
        this.items.set(key, value);
    }

    public removeItem(key: string): void {
        this.items.delete(key);
    }
}

class RefusingNoticeStorage implements NoticeStorage {
    public getItem(): string | null {
        throw new Error("storage is off");
    }

    public setItem(): void {
        throw new Error("storage is off");
    }

    public removeItem(): void {
        throw new Error("storage is off");
    }
}

class EditorLocation implements ReloadablePageLocation {
    public readonly pathname = EDITOR_PATH;
    public readonly search = EDITOR_SEARCH;
    public readonly hash = EDITOR_HASH;
    public readonly replacedBy: string[] = [];

    public replace(url: string): void {
        this.replacedBy.push(url);
    }
}

class PlayButton implements NoticeHost {
    public readonly children: unknown[] = [START_BUTTON];
    public readonly ownerDocument = {createElement: (): NoticeParagraph => ({textContent: null})};

    public querySelector(): unknown {
        return START_BUTTON;
    }

    public insertBefore(node: NoticeParagraph, child: unknown): unknown {
        this.children.splice(this.children.indexOf(child), 0, node);
        return node;
    }
}

class GpuPageWorker implements WorldWorker {
    public terminated = false;
    private readonly listeners: ((event: {readonly data: unknown}) => void)[] = [];

    public postMessage(_message: PageToWorldMessage, _transfer: PageTransferable[]): void {
    }

    public addEventListener(type: "message" | "error", listener: (event: never) => void): void {
        if (type === "message") this.listeners.push(listener as (event: {readonly data: unknown}) => void);
    }

    public terminate(): void {
        this.terminated = true;
    }

    public emit(message: WorldToPageMessage): void {
        for (const listener of this.listeners) listener({data: message});
    }
}

class GpuPageDisplay implements GpuWorldDisplay {
    public readonly errors: string[] = [];

    public surfaceSize(): PixelSurfaceSize {
        return PIXEL_SURFACE;
    }

    public transferCanvas(): OffscreenCanvas {
        return offscreenCanvas();
    }

    public onResize(): () => void {
        return () => undefined;
    }

    public showStatus(): void {
    }

    public hideStatus(): void {
    }

    public showError(text: string): void {
        this.errors.push(text);
    }

    public showScreenUnit(): void {
    }
}

const savedNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");

function useWorkerGpuWithoutAdapter(): void {
    const gpu = {requestAdapter: () => Promise.resolve(null), getPreferredCanvasFormat: () => FORMAT} as unknown as GpuEntryPoint;
    Object.defineProperty(globalThis, "navigator", {value: {gpu}, configurable: true, writable: true});
}

function useWorkerGpu(device: FakeGpuDevice): void {
    const adapter = {requestDevice: () => Promise.resolve(device)};
    const gpu = {requestAdapter: () => Promise.resolve(adapter), getPreferredCanvasFormat: () => FORMAT} as unknown as GpuEntryPoint;
    Object.defineProperty(globalThis, "navigator", {value: {gpu}, configurable: true, writable: true});
}

async function gpuWorker(device: LosableGpuDevice): Promise<FakeScope> {
    useWorkerGpu(device);
    const scope = new FakeScope(), canvas = Object.assign(offscreenCanvas(), {getContext: () => new WebGpuContext(new FakeCanvas(), FORMAT)});
    const opening = PageConnection.open(scope, new MemoryFileSource());
    withOffscreenCanvasGlobal(() => scope.send({...PIXEL_INIT, canvas} as PageToWorldMessage));
    await requestGpuDevice(await opening);
    return scope;
}

afterEach(() => {
    if (savedNavigator === undefined) delete (globalThis as {navigator?: unknown}).navigator;
    else Object.defineProperty(globalThis, "navigator", savedNavigator);
});

describe("a gpu page whose device is lost", () => {
    test("the worker tells the page the device was lost, unless it was destroyed on purpose", async () => {
        const device = new LosableGpuDevice(), scope = await gpuWorker(device);
        device.lose({reason: LOST_UNEXPECTEDLY, message: DRIVER_RESET});
        await nextTask();
        expect(scope.posted.filter(message => message.type === "gpuDeviceLost" || message.type === "error")).toEqual([{type: "gpuDeviceLost", message: LOST_MESSAGE}]);
        const destroyed = new LosableGpuDevice(), quiet = await gpuWorker(destroyed);
        destroyed.lose({reason: LOST_ON_PURPOSE, message: DRIVER_RESET});
        await nextTask();
        expect(quiet.posted.filter(message => message.type === "gpuDeviceLost" || message.type === "error")).toEqual([]);
    });

    test("the page warns, keeps the notice and reloads with ?backend=pixels and its other parameters, leaving the worker to the leave guard; the reloaded page warns and shows the notice once", async () => {
        const device = new LosableGpuDevice(), scope = await gpuWorker(device);
        const worker = new GpuPageWorker(), display = new GpuPageDisplay(), location = new EditorLocation(), storage = new MemoryNoticeStorage(), warnings: string[] = [];
        const warn = (notice: string) => warnings.push(notice);
        connectWorldWorker(display, worker, {name: NAME, onGpuDeviceLost: message => reloadWithPixelsBackend(message, location, storage, warn)});
        device.lose({reason: LOST_UNEXPECTEDLY, message: DRIVER_RESET});
        await nextTask();
        for (const message of scope.posted) worker.emit(message);
        const notice = gpuDeviceLostNotice(LOST_MESSAGE);
        expect([location.replacedBy, warnings, [...storage.items]]).toEqual([[RELOADED_URL], [notice], [[GPU_DEVICE_LOST_NOTICE_KEY, notice]]]);
        expect([worker.terminated, display.errors]).toEqual([false, []]);
        const play = new PlayButton();
        showGpuDeviceLostNotice(play, takeGpuDeviceLostNotice(storage), warn);
        expect([play.children, warnings]).toEqual([[{textContent: notice}, START_BUTTON], [notice, notice]]);
        expect(takeGpuDeviceLostNotice(storage)).toBeUndefined();
    });

    test("a page without a device lost handler shows the loss as an error and ends the worker", () => {
        const worker = new GpuPageWorker(), display = new GpuPageDisplay();
        connectWorldWorker(display, worker, {name: NAME});
        worker.emit({type: "gpuDeviceLost", message: LOST_MESSAGE});
        expect([worker.terminated, display.errors]).toEqual([true, [`Could not start ${NAME}: ${LOST_MESSAGE}`]]);
    });

    test("without session storage the page still reloads with ?backend=pixels, and the reloaded page shows nothing", () => {
        const location = new EditorLocation(), warnings: string[] = [];
        reloadWithPixelsBackend(LOST_MESSAGE, location, new RefusingNoticeStorage(), notice => warnings.push(notice));
        reloadWithPixelsBackend(LOST_MESSAGE, location, undefined, notice => warnings.push(notice));
        expect([location.replacedBy, warnings.length]).toEqual([[RELOADED_URL, RELOADED_URL], 2]);
        const play = new PlayButton();
        showGpuDeviceLostNotice(play, takeGpuDeviceLostNotice(new RefusingNoticeStorage()), notice => warnings.push(notice));
        showGpuDeviceLostNotice(play, takeGpuDeviceLostNotice(undefined), notice => warnings.push(notice));
        expect([play.children, warnings.length]).toEqual([[START_BUTTON], 2]);
    });

    test("the reload search sets the backend to pixels in place or adds it, keeping every other parameter", () => {
        expect(searchWithPixelsBackend(EDITOR_SEARCH)).toBe("?backend=pixels&project=demo%2F2d&nested=demo%2Fswarm");
        expect(searchWithPixelsBackend("?project=demo%2F2d")).toBe("?project=demo%2F2d&backend=pixels");
        expect(searchWithPixelsBackend("")).toBe("?backend=pixels");
    });
});

describe("a gpu page whose start fails", () => {
    test("a worker that gets no adapter tells the page WebGPU is unavailable rather than failing", async () => {
        useWorkerGpuWithoutAdapter();
        const scope = new FakeScope(), canvas = offscreenCanvas();
        const opening = PageConnection.open(scope, new MemoryFileSource());
        withOffscreenCanvasGlobal(() => scope.send({...PIXEL_INIT, canvas} as PageToWorldMessage));
        const page = await opening;
        const failure = await requestGpuDevice(page).then(() => undefined, (error: unknown) => error);
        expect(failure instanceof GpuUnavailableError).toBe(true);
        page.fail(failure);
        page.fail(new Error("manifest missing"));
        expect(scope.posted.filter(message => message.type === "gpuUnavailable" || message.type === "error")).toEqual([
            {type: "gpuUnavailable", message: NO_ADAPTER_MESSAGE},
            {type: "error", message: "manifest missing"},
        ]);
    });

    test("WebGPU unavailable in the worker ends it and hands the message to the startup fallback, showing no error", () => {
        const worker = new GpuPageWorker(), display = new GpuPageDisplay(), fallbacks: string[] = [], reloads: string[] = [];
        connectWorldWorker(display, worker, {name: NAME, onGpuDeviceLost: message => reloads.push(message), onGpuStartupFailure: message => fallbacks.push(message)});
        worker.emit({type: "gpuUnavailable", message: NO_ADAPTER_MESSAGE});
        expect([worker.terminated, display.errors, fallbacks, reloads]).toEqual([true, [], [NO_ADAPTER_MESSAGE], []]);
    });

    test("a device lost before the world is ready falls back; once ready, a loss goes to the device lost handler", () => {
        const starting = new GpuPageWorker(), fallbacks: string[] = [], reloads: string[] = [];
        const options = {name: NAME, onGpuDeviceLost: (message: string) => reloads.push(message), onGpuStartupFailure: (message: string) => fallbacks.push(message)};
        connectWorldWorker(new GpuPageDisplay(), starting, options);
        starting.emit({type: "gpuDeviceLost", message: LOST_MESSAGE});
        expect([starting.terminated, fallbacks, reloads]).toEqual([true, [LOST_MESSAGE], []]);

        const running = new GpuPageWorker();
        connectWorldWorker(new GpuPageDisplay(), running, options);
        running.emit({type: "ready"});
        running.emit({type: "gpuDeviceLost", message: LOST_MESSAGE});
        expect([running.terminated, fallbacks, reloads]).toEqual([false, [LOST_MESSAGE], [LOST_MESSAGE]]);
    });

    test("without a startup fallback, WebGPU unavailable in the worker is shown as a failure to start", () => {
        const worker = new GpuPageWorker(), display = new GpuPageDisplay();
        connectWorldWorker(display, worker, {name: NAME, onGpuDeviceLost: () => undefined});
        worker.emit({type: "gpuUnavailable", message: NO_ADAPTER_MESSAGE});
        expect([worker.terminated, display.errors]).toEqual([true, [`Could not start ${NAME}: ${NO_ADAPTER_MESSAGE}`]]);
    });

    test("the fallback notice names the pixels backend and the reason", () => {
        expect(gpuStartupFallbackNotice(LOST_MESSAGE)).toBe(`Started with ?backend=pixels because ${LOST_MESSAGE}`);
    });
});
