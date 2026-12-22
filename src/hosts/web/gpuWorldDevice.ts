import {GpuCanvasPixelPresenter, GpuDeviceResource} from "../../backends/gpu";
import type {GpuEntryPoint, GpuRepeatedFrameSkippingFactory} from "../../backends/gpu";
import {optionalFeature} from "../../engine/platform/platform";
import {GpuUnavailableError} from "./gpuUnavailableError";
import type {PageConnection} from "./worldWorkerPlatform";

export function webGpuUnavailableMessage(reason: string): string {
    return `WebGPU is unavailable in the world worker (${reason}); open the page with ?backend=pixels`;
}

function workerGpu(): GpuEntryPoint | undefined {
    return optionalFeature("gpu", () => (globalThis as {navigator?: {gpu?: GpuEntryPoint}}).navigator?.gpu);
}

function messageOf(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

export async function requestGpuDevice(page: PageConnection, repeatedFrameSkippingOrNone?: GpuRepeatedFrameSkippingFactory): Promise<GpuDeviceResource> {
    const gpu = workerGpu();
    if (gpu === undefined) throw new GpuUnavailableError(webGpuUnavailableMessage("navigator.gpu is missing"));
    const canvas = page.gpuCanvas();
    try {
        return await GpuDeviceResource.request(canvas, gpu, message => page.reportGpuDeviceLost(message), repeatedFrameSkippingOrNone);
    } catch (error) {
        throw new GpuUnavailableError(webGpuUnavailableMessage(messageOf(error)));
    }
}

export function gpuCanvasPresenter(page: PageConnection, gpu: GpuDeviceResource): GpuCanvasPixelPresenter {
    return new GpuCanvasPixelPresenter(page.pixelPresenter(), gpu, (x, y) => page.showScreenUnit(x, y));
}
