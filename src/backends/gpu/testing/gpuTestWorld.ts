import type {World} from "../../../engine/core";
import {Camera} from "../../../engine/rendering/camera";
import {FieldOfView} from "../../../engine/rendering/3d/fieldOfView";
import {MemoryPlatform} from "../../../engine/testing/memoryPlatform";
import {LocalPosition, LocalToWorld} from "../../../engine/translation";
import {MemoryPixelPresenter} from "../../pixels/memoryPixelPresenter";
import type {PixelPresenterSize} from "../../pixels/pixelPresenter";
import {PixelPresenterResource} from "../../pixels/pixelPresenterResource";
import {GpuCanvasPixelPresenter} from "../gpuCanvasPixelPresenter";
import {GpuDeviceResource} from "../gpuDeviceResource";
import {GpuFrame} from "../gpuFrame";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice} from "./fakeGpuDevice";

const CANVAS_FORMAT: GPUTextureFormat = "bgra8unorm";
const NO_DELAY_MS = 0;

export interface GpuTestWorld {
    readonly world: World;
    readonly device: FakeGpuDevice;
    readonly canvas: FakeCanvas;
    readonly context: FakeCanvasContext;
    readonly surface: MemoryPixelPresenter;
    readonly errors: unknown[];
}

function ignoreScreenUnit(): void {
}

export function createGpuTestWorld(size: PixelPresenterSize, WorldType: typeof World, format: GPUTextureFormat = CANVAS_FORMAT): GpuTestWorld {
    const world = new WorldType({platform: new MemoryPlatform()});
    const errors: unknown[] = [];
    world.onStopped.add(event => errors.push(event.error));
    const device = new FakeGpuDevice(), canvas = new FakeCanvas(), surface = new MemoryPixelPresenter(size);
    const context = new FakeCanvasContext(canvas, format);
    const gpu = new GpuDeviceResource(device, new GpuFrame(device, context, canvas, format));
    world.resources.insert(gpu);
    world.resources.insert(new PixelPresenterResource(new GpuCanvasPixelPresenter(surface, gpu, ignoreScreenUnit)));
    world.entityManager.createEntity("camera", [new Camera(), new LocalToWorld(), new LocalPosition(), new FieldOfView()]);
    return {world, device, canvas, context, surface, errors};
}

export function nextTask(): Promise<void> {
    return new Promise<void>(done => setTimeout(done, NO_DELAY_MS));
}

export async function stepGpuWorld({world, device}: Pick<GpuTestWorld, "world" | "device">, times: number = 1): Promise<void> {
    for (let i = 0; i < times; i++) {
        world.step();
        device.queue.completeSubmittedWork();
        await nextTask();
    }
}
