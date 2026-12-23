import {describe, expect, test} from "../../engine/testing/harness";
import {World} from "../../engine/core";
import {Camera} from "../../engine/rendering/camera";
import {HostedWorldScene} from "../../engine/testing/hostedWorldScene";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {MemoryPixelPresenter} from "../pixels/memoryPixelPresenter";
import {installGpuBackend, replaceGpuPresentation} from "./gpuBackend";
import type {GpuPresentation} from "./gpuBackend";
import {GpuCanvasPixelPresenter} from "./gpuCanvasPixelPresenter";
import {GpuDeviceResource} from "./gpuDeviceResource";
import {GpuFrame} from "./gpuFrame";
import type {GpuWorldViewFrame} from "./gpuWorldViewFrame";
import {HostedGpuWorlds} from "./hostedGpuWorlds";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice} from "./testing/fakeGpuDevice";
import {consoleRecorderPerTest} from "./testing/consoleRecording";
import {GPU_UI_PASSES} from "./ui/uiGpuPassSystem";
import {GPU_UI_WORLD_VIEW_PASSES} from "./uiWorldViewGpuPassSystem";

const FORMAT: GPUTextureFormat = "bgra8unorm";
const PAGE = {widthPx: 800, heightPx: 480};
const VIEW = {width: 80, height: 25};
const SETTLE_FRAMES = 5;

const recordConsole = consoleRecorderPerTest();

class FakeBitmap {
    public closed = false;

    public constructor(public readonly width: number, public readonly height: number) {
    }

    public close(): void {
        this.closed = true;
    }
}

class BitmapCanvas extends FakeCanvas {
    public readonly bitmaps: FakeBitmap[] = [];

    public transferToImageBitmap(): FakeBitmap {
        const bitmap = new FakeBitmap(this.width, this.height);
        this.bitmaps.push(bitmap);
        return bitmap;
    }
}

function ignore(): void {
}

class GpuPage {
    public readonly world = new World({platform: new MemoryPlatform()});
    public readonly childCanvases: BitmapCanvas[] = [];
    public readonly releasedCanvases: FakeCanvas[] = [];
    public device = new FakeGpuDevice();

    public constructor() {
        this.world.resources.insert(new HostedGpuWorlds(() => {
            const canvas = new BitmapCanvas();
            this.childCanvases.push(canvas);
            return canvas as unknown as OffscreenCanvas;
        }));
        const {device, presenter} = this.presentation();
        installGpuBackend(this.world, device, presenter, [...GPU_UI_PASSES, ...GPU_UI_WORLD_VIEW_PASSES]);
        this.world.entityManager.createEntity("camera", [new Camera()]);
    }

    public loseDevice(): void {
        this.device = new FakeGpuDevice();
        replaceGpuPresentation(this.world, () => this.presentation());
    }

    private presentation(): GpuPresentation {
        const gpu = this.device, canvas = new FakeCanvas();
        const device = new GpuDeviceResource(gpu, new GpuFrame(gpu, new FakeCanvasContext(canvas, FORMAT), canvas, FORMAT), undefined, target => {
            const drawn = target as unknown as FakeCanvas;
            return new GpuFrame(gpu, new FakeCanvasContext(drawn, FORMAT), drawn, FORMAT, () => this.releasedCanvases.push(drawn));
        });
        return {device, presenter: new GpuCanvasPixelPresenter(new MemoryPixelPresenter(PAGE), device, ignore)};
    }
}

async function shownScene(): Promise<{readonly page: GpuPage, readonly scene: HostedWorldScene}> {
    recordConsole();
    const page = new GpuPage();
    const scene: HostedWorldScene = new HostedWorldScene(page.world, VIEW, {backends: {gpu: () => ({passes: GPU_UI_PASSES, start: () => scene.child.start("child")})}});
    await framesOn(page, scene, SETTLE_FRAMES);
    return {page, scene};
}

async function framesOn(page: GpuPage, scene: HostedWorldScene, count: number): Promise<void> {
    for (let frame = 0; frame < count; frame++) {
        await scene.frames(1);
        page.device.queue.completeSubmittedWork();
        await scene.frames(1);
    }
}

describe("HostedWorldView on the gpu backend", () => {
    test("the child draws on the page's device into a canvas of the view's size, and the page copies its bitmaps", async () => {
        const {page, scene} = await shownScene();
        const [canvas] = page.childCanvases;
        expect([scene.view.state, scene.view.error, page.childCanvases.length, canvas.width, canvas.height]).toEqual(["running", undefined, 1, 640, 400]);
        expect(GpuDeviceResource.deviceOf(scene.child.world).device).toBe(GpuDeviceResource.deviceOf(page.world).device);
        const {bitmap, widthPx, heightPx} = scene.view.frames.frame as GpuWorldViewFrame;
        expect([bitmap === (canvas.bitmaps.at(-1) as unknown), widthPx, heightPx]).toEqual([true, 640, 400]);
        expect(page.device.queue.externalImageCopies.map(copy => copy.source.source as unknown).at(-1)).toBe(bitmap);
    });

    test("bitmaps are closed once replaced, and all of them and the canvas are let go of when the view closes", async () => {
        const {page, scene} = await shownScene();
        const [canvas] = page.childCanvases;
        scene.child.show("changed");
        await framesOn(page, scene, SETTLE_FRAMES);
        expect([canvas.bitmaps.length > 1, canvas.bitmaps.filter(bitmap => !bitmap.closed).length]).toEqual([true, 1]);
        scene.view.close();
        expect([canvas.bitmaps.filter(bitmap => !bitmap.closed).length, page.releasedCanvases, page.world.resources.get(HostedGpuWorlds).count]).toEqual([0, [canvas], 0]);
    });

    test("when the page gets a new device, the child goes on drawing on it", async () => {
        const {page, scene} = await shownScene();
        page.loseDevice();
        await framesOn(page, scene, SETTLE_FRAMES);
        expect([scene.view.state, page.childCanvases.length, page.childCanvases[1].bitmaps.length > 0]).toEqual(["running", 2, true]);
        expect(GpuDeviceResource.deviceOf(scene.child.world).device === (page.device as unknown)).toBe(true);
    });
});
