import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice} from "../../backends/gpu/testing/fakeGpuDevice";
import {
    GPU_DEVICE_LOST_NOTICE_KEY,
    gpuDeviceLostNotice,
    reloadWithPixelsBackend,
    searchWithPixelsBackend,
    showGpuDeviceLostNotice,
    takeGpuDeviceLostNotice,
} from "./gpuDeviceLostReload";
import type {NoticeHost, NoticeParagraph, NoticeStorage, ReloadablePageLocation} from "./gpuDeviceLostReload";
import {requestGpuDevice, webGpuUnavailableMessage} from "./gpuWorldDevice";
import {offscreenCanvas} from "./offscreenCanvasTestFixtures";
import {connectedPage, FakeGpuDisplay, PAGE_NAME} from "./testing/fakeWorldWorker";
import {memoryStorage} from "./testing/memoryStorage";
import type {WorldToPageMessage} from "./worldWorkerProtocol";
import {FakeScope, nextTask, openGpuConnection} from "./worldWorkerTestFixtures";

const FORMAT: GPUTextureFormat = "bgra8unorm";
const DRIVER_RESET = "the driver was reset";
const LOST_MESSAGE = `the WebGPU device was lost (unknown): ${DRIVER_RESET}`;
const NO_ADAPTER_MESSAGE = webGpuUnavailableMessage("no WebGPU adapter is available");
const START_BUTTON = {className: "start"};
const RELOADED_URL = "/app/?backend=pixels&project=demo%2F2d&nested=demo%2Fswarm#scene";

type DeviceLoss = Pick<GPUDeviceLostInfo, "reason" | "message">;

class LosableGpuDevice extends FakeGpuDevice {
    public lose: (info: DeviceLoss) => void = () => undefined;
    public readonly lost = new Promise<DeviceLoss>(resolve => this.lose = resolve);

    public destroy(): void {
    }
}

class PlayButton implements NoticeHost {
    public readonly children: unknown[] = [START_BUTTON];
    public readonly ownerDocument = {createElement: (): NoticeParagraph => ({textContent: null})};

    public querySelector(): unknown {
        return START_BUTTON;
    }

    public insertBefore(node: NoticeParagraph, child: unknown): void {
        this.children.splice(this.children.indexOf(child), 0, node);
    }
}

class EditorLocation implements ReloadablePageLocation {
    public readonly pathname = "/app/";
    public readonly search = "?backend=gpu&project=demo%2F2d&nested=demo%2Fswarm";
    public readonly hash = "#scene";
    public readonly replacedBy: string[] = [];

    public replace(url: string): void {
        this.replacedBy.push(url);
    }
}

const savedNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");

function useWorkerGpu(deviceOrNone?: FakeGpuDevice): void {
    const adapter = deviceOrNone === undefined ? null : {requestDevice: async () => deviceOrNone};
    Object.defineProperty(globalThis, "navigator", {value: {gpu: {requestAdapter: async () => adapter, getPreferredCanvasFormat: () => FORMAT}}, configurable: true, writable: true});
}

afterEach(() => {
    if (savedNavigator === undefined) delete (globalThis as {navigator?: unknown}).navigator;
    else Object.defineProperty(globalThis, "navigator", savedNavigator);
});

describe("the world worker of a gpu page", () => {
    test("tells the page the device was lost, unless it was destroyed on purpose", async () => {
        const losses: [reason: GPUDeviceLostReason, posted: WorldToPageMessage[]][] = [["unknown", [{type: "gpuDeviceLost", message: LOST_MESSAGE}]], ["destroyed", []]];
        for (const [reason, posted] of losses) {
            const device = new LosableGpuDevice(), scope = new FakeScope();
            useWorkerGpu(device);
            const context = Object.assign(new FakeCanvasContext(new FakeCanvas(), FORMAT), {configure: () => undefined, unconfigure: () => undefined});
            await requestGpuDevice(await openGpuConnection(scope, Object.assign(offscreenCanvas(), {getContext: () => context}) as unknown as OffscreenCanvas));
            device.lose({reason, message: DRIVER_RESET});
            await nextTask();
            expect(scope.posted.filter(message => message.type !== "screenUnit")).toEqual(posted);
        }
    });

    test("without an adapter tells the page WebGPU is unavailable rather than failing", async () => {
        useWorkerGpu();
        const scope = new FakeScope(), page = await openGpuConnection(scope);
        await requestGpuDevice(page).catch(error => page.fail(error));
        expect(scope.posted).toEqual([{type: "gpuUnavailable", message: NO_ADAPTER_MESSAGE}]);
    });
});

describe("a gpu page told of a failure", () => {
    const LOST: WorldToPageMessage = {type: "gpuDeviceLost", message: LOST_MESSAGE}, UNAVAILABLE: WorldToPageMessage = {type: "gpuUnavailable", message: NO_ADAPTER_MESSAGE};
    const HANDLES_NOTHING = {reloads: false, fallsBack: false}, RELOADS = {reloads: true, fallsBack: false}, RELOADS_OR_FALLS_BACK = {reloads: true, fallsBack: true};
    const CASES: [proves: string, page: typeof HANDLES_NOTHING, messages: WorldToPageMessage[], terminated: boolean, heard: string[]][] = [
        ["shows a loss it has no handler for as an error and ends the worker", HANDLES_NOTHING, [LOST], true, [`error: Could not start ${PAGE_NAME}: ${LOST_MESSAGE}`]],
        ["falls back when the device is lost before the world is ready", RELOADS_OR_FALLS_BACK, [LOST], true, [`fallback: ${LOST_MESSAGE}`]],
        ["reloads when the device is lost once ready, leaving the worker to the leave guard", RELOADS_OR_FALLS_BACK, [{type: "ready"}, LOST], false, [`reload: ${LOST_MESSAGE}`]],
        ["falls back when the worker has no WebGPU", RELOADS_OR_FALLS_BACK, [UNAVAILABLE], true, [`fallback: ${NO_ADAPTER_MESSAGE}`]],
        ["without a fallback shows that the worker has no WebGPU as a failure to start", RELOADS, [UNAVAILABLE], true, [`error: Could not start ${PAGE_NAME}: ${NO_ADAPTER_MESSAGE}`]],
    ];
    for (const [proves, {reloads, fallsBack}, messages, terminated, heard] of CASES) {
        test(proves, () => {
            const handled: string[] = [], {display, worker} = connectedPage({
                ...(reloads ? {onGpuDeviceLost: (message: string) => handled.push(`reload: ${message}`)} : {}),
                ...(fallsBack ? {onGpuStartupFailure: (message: string) => handled.push(`fallback: ${message}`)} : {}),
            }, new FakeGpuDisplay());
            for (const message of messages) worker.emit(message);
            expect([worker.terminated, [...handled, ...display.shown.filter(text => text.startsWith("error"))]]).toEqual([terminated, heard]);
        });
    }
});

describe("the reload of a gpu page whose device is lost", () => {
    test("warns, keeps the notice and reloads with ?backend=pixels and its other parameters; the reloaded page warns and shows the notice once", () => {
        const location = new EditorLocation(), items = new Map<string, string>(), storage = memoryStorage(items), warnings: string[] = [], play = new PlayButton();
        const warn = (warning: string) => warnings.push(warning), notice = gpuDeviceLostNotice(LOST_MESSAGE);
        reloadWithPixelsBackend(LOST_MESSAGE, location, storage, warn);
        expect([location.replacedBy, warnings, [...items]]).toEqual([[RELOADED_URL], [notice], [[GPU_DEVICE_LOST_NOTICE_KEY, notice]]]);
        showGpuDeviceLostNotice(play, takeGpuDeviceLostNotice(storage), warn);
        expect([play.children, warnings]).toEqual([[{textContent: notice}, START_BUTTON], [notice, notice]]);
        expect(takeGpuDeviceLostNotice(storage)).toBeUndefined();
        expect([searchWithPixelsBackend("?project=demo"), searchWithPixelsBackend("")]).toEqual(["?project=demo&backend=pixels", "?backend=pixels"]);
    });

    test("still happens without session storage, and the reloaded page shows nothing", () => {
        const refuse = (): never => {
            throw new Error("storage is off");
        };
        const refusing: NoticeStorage = {getItem: refuse, setItem: refuse, removeItem: refuse};
        for (const storage of [refusing, undefined]) {
            const location = new EditorLocation(), play = new PlayButton(), warnings: string[] = [];
            reloadWithPixelsBackend(LOST_MESSAGE, location, storage, warning => warnings.push(warning));
            showGpuDeviceLostNotice(play, takeGpuDeviceLostNotice(storage), warning => warnings.push(warning));
            expect([location.replacedBy, warnings.length, play.children]).toEqual([[RELOADED_URL], 1, [START_BUTTON]]);
        }
    });
});
