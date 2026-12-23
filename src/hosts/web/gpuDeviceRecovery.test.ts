import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import {GpuDeviceResource, installGpuBackend} from "../../backends/gpu";
import {UiGpuPassSystem} from "../../backends/gpu/ui/uiGpuPassSystem";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice} from "../../backends/gpu/testing/fakeGpuDevice";
import {consoleRecorderPerTest} from "../../backends/gpu/testing/consoleRecording";
import {PixelRenderSystemGroup} from "../../backends/pixels/pixelRenderSystemGroup";
import {World} from "../../engine/core/world";
import {PresentationStats} from "../../engine/rendering/presentationStats";
import {Camera} from "../../engine/rendering/camera";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {LocalPosition, LocalToWorld} from "../../engine/translation";
import {MS_BETWEEN_RECOVERY_ATTEMPTS, RECOVERIES_PER_WINDOW, recoverLostGpuDevice, RECOVERY_ATTEMPTS, RECOVERY_WINDOW_MS} from "./gpuDeviceRecovery";
import {gpuCanvasPresenter, requestGpuDevice} from "./gpuWorldDevice";
import {offscreenCanvas, withOffscreenCanvasGlobal} from "./offscreenCanvasTestFixtures";
import type {WorldToPageMessage} from "./worldWorkerProtocol";
import {FakeScope, nextTask, openGpuConnection} from "./worldWorkerTestFixtures";

const FORMAT: GPUTextureFormat = "bgra8unorm";
const DRIVER_RESET = "the driver was reset";
const LOST_MESSAGE = `the WebGPU device was lost (unknown): ${DRIVER_RESET}`;
const NO_FAILURES = 0;
const CONFIGURED = "configured";
const UNCONFIGURED = "unconfigured";
const FIRST_CANVAS = 0;

type DeviceLoss = Pick<GPUDeviceLostInfo, "reason" | "message">;

class LosableGpuDevice extends FakeGpuDevice {
    public lose: (info: DeviceLoss) => void = () => undefined;
    public readonly lost = new Promise<DeviceLoss>(resolve => this.lose = resolve);
    public destroyed = false;

    public destroy(): void {
        this.destroyed = true;
        this.lose({reason: "destroyed", message: ""});
    }
}

class LosableGpu {
    public readonly devices: LosableGpuDevice[] = [];
    public failuresAhead = NO_FAILURES;
    public requests = 0;

    public readonly getPreferredCanvasFormat = (): GPUTextureFormat => FORMAT;

    public readonly requestAdapter = async (): Promise<unknown> => {
        this.requests++;
        if (this.failuresAhead > NO_FAILURES) {
            this.failuresAhead--;
            return null;
        }
        return {
            requestDevice: async () => {
                const device = new LosableGpuDevice();
                this.devices.push(device);
                return device;
            },
        };
    };

    public get current(): LosableGpuDevice {
        return this.devices[this.devices.length - 1];
    }
}

class RecordingContext extends FakeCanvasContext {
    public readonly heard: string[] = [];

    public configure(): void {
        this.heard.push(CONFIGURED);
    }

    public unconfigure(): void {
        this.heard.push(UNCONFIGURED);
    }
}

class CanvasGivingPage extends FakeScope {
    public readonly contexts: RecordingContext[] = [];

    public override postMessage(message: WorldToPageMessage, transfer: ArrayBuffer[] = []): void {
        super.postMessage(message, transfer);
        if (message.type === "newGpuCanvas") queueMicrotask(() => withOffscreenCanvasGlobal(() => this.send({type: "gpuCanvas", canvas: this.newCanvas()})));
    }

    public newCanvas(): OffscreenCanvas {
        const context = new RecordingContext(new FakeCanvas(), FORMAT);
        this.contexts.push(context);
        return Object.assign(offscreenCanvas(), {getContext: () => context}) as unknown as OffscreenCanvas;
    }
}

const recordConsole = consoleRecorderPerTest();
const savedNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");

afterEach(() => {
    if (savedNavigator === undefined) delete (globalThis as {navigator?: unknown}).navigator;
    else Object.defineProperty(globalThis, "navigator", savedNavigator);
});

async function gpuWorld() {
    recordConsole();
    const gpu = new LosableGpu(), scope = new CanvasGivingPage(), waits: number[] = [], clock = {nowMs: 0};
    Object.defineProperty(globalThis, "navigator", {value: {gpu}, configurable: true, writable: true});
    const page = await openGpuConnection(scope, scope.newCanvas());
    const device = await requestGpuDevice(page);
    const world = new World({platform: new MemoryPlatform()});
    installGpuBackend(world, device, gpuCanvasPresenter(page, device), [UiGpuPassSystem]);
    recoverLostGpuDevice(world, page, {
        now: () => clock.nowMs,
        wait: async ms => {
            waits.push(ms);
        },
    });
    world.entityManager.createEntity("camera", [new Camera(), new LocalToWorld(), new LocalPosition()]);
    world.step();
    const loseDevice = async (): Promise<void> => {
        gpu.current.lose({reason: "unknown", message: `${DRIVER_RESET}.`});
        await nextTask();
    };
    const lossesTold = (): string[] => scope.posted.flatMap(message => message.type === "gpuDeviceLost" ? [message.message] : []);
    return {gpu, world, contexts: scope.contexts, waits, clock, loseDevice, lossesTold};
}

describe("a gpu world whose device is lost", () => {
    test("goes on with its entities and draws with a new device on a new canvas, telling the page of no loss", async () => {
        const {gpu, world, contexts, loseDevice, lossesTold} = await gpuWorld();
        const kept = world.entityManager.createEntity("kept", [new LocalPosition()]);
        const passBefore = world.tryGetSystem(UiGpuPassSystem), systemsBefore = [...world.systems()].map(system => system.constructor).sort();
        await loseDevice();
        const [lost, replacement] = gpu.devices;
        expect([gpu.devices.length, lost.destroyed, replacement.destroyed]).toEqual([2, true, false]);
        expect(contexts.map(context => context.heard)).toEqual([[CONFIGURED, UNCONFIGURED], [CONFIGURED]]);
        const drawnOnLostCanvas = contexts[FIRST_CANVAS].currentTextures.length;
        expect(GpuDeviceResource.deviceOf(world).device).toBe(replacement);
        expect(world.resources.tryGet(PresentationStats)).toBe(GpuDeviceResource.deviceOf(world).frame.stats);
        expect(world.tryGetSystem(UiGpuPassSystem) === passBefore).toBe(false);
        expect([...world.systems()].map(system => system.constructor).sort()).toEqual(systemsBefore);
        expect(replacement.queue.submissions.length > 0).toBe(true);
        const submissionsToLost = lost.queue.submissions.length;
        world.step();
        expect([lost.queue.submissions.length, contexts[FIRST_CANVAS].currentTextures.length]).toEqual([submissionsToLost, drawnOnLostCanvas]);
        expect([world.entityManager.exists(kept), lossesTold()]).toEqual([true, []]);
    });

    test("asks again while no device can be had, drawing nothing until then", async () => {
        const {gpu, world, waits, loseDevice, lossesTold} = await gpuWorld();
        gpu.failuresAhead = RECOVERY_ATTEMPTS - 1;
        await loseDevice();
        expect(waits).toEqual(Array.from({length: RECOVERY_ATTEMPTS - 1}, () => MS_BETWEEN_RECOVERY_ATTEMPTS));
        expect([gpu.devices.length, world.tryGetSystem(PixelRenderSystemGroup)?.enabled, lossesTold()]).toEqual([2, true, []]);
    });

    test("tells the page of the loss once no device could be had, and draws no more", async () => {
        const {gpu, world, loseDevice, lossesTold} = await gpuWorld();
        gpu.failuresAhead = RECOVERY_ATTEMPTS;
        await loseDevice();
        expect(lossesTold()).toEqual([`${LOST_MESSAGE}, and no new one could be used: no WebGPU adapter is available`]);
        expect([gpu.devices.length, world.tryGetSystem(PixelRenderSystemGroup)?.enabled]).toEqual([1, false]);
    });

    test("gives up when devices keep getting lost, and starts counting anew after a while", async () => {
        const {gpu, clock, loseDevice, lossesTold} = await gpuWorld();
        for (let loss = 0; loss < RECOVERIES_PER_WINDOW; loss++) await loseDevice();
        clock.nowMs = RECOVERY_WINDOW_MS;
        for (let loss = 0; loss < RECOVERIES_PER_WINDOW; loss++) await loseDevice();
        expect([gpu.devices.length, lossesTold()]).toEqual([1 + 2 * RECOVERIES_PER_WINDOW, []]);
        await loseDevice();
        expect(lossesTold()).toEqual([`${LOST_MESSAGE}, and no new one could be used: it was lost ${RECOVERIES_PER_WINDOW} times before within ${RECOVERY_WINDOW_MS} ms`]);
    });
});
