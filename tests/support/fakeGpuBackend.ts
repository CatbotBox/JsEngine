import type {World} from "../../src/engine/core";
import type {RenderPassCtor} from "../../src/engine/rendering/renderPasses";
import {installGpuBackend} from "../../src/backends/gpu/gpuBackend";
import {GpuCanvasPixelPresenter} from "../../src/backends/gpu/gpuCanvasPixelPresenter";
import {GpuDeviceResource} from "../../src/backends/gpu/gpuDeviceResource";
import {GpuFrame} from "../../src/backends/gpu/gpuFrame";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice} from "../../src/backends/gpu/testing";
import {MemoryPixelPresenter} from "../../src/backends/pixels";
import type {PixelPresenterSize} from "../../src/backends/pixels";

const CANVAS_FORMAT: GPUTextureFormat = "bgra8unorm";

function ignoreScreenUnit(): void {
}

export function installFakeGpuBackend(world: World, size: PixelPresenterSize, passes: readonly RenderPassCtor[]): FakeGpuDevice {
    const device = new FakeGpuDevice(), canvas = new FakeCanvas();
    const gpu = new GpuDeviceResource(device, new GpuFrame(device, new FakeCanvasContext(canvas, CANVAS_FORMAT), canvas, CANVAS_FORMAT));
    installGpuBackend(world, gpu, new GpuCanvasPixelPresenter(new MemoryPixelPresenter(size), gpu, ignoreScreenUnit), passes);
    return device;
}
