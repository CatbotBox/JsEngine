import {alsoOnRatioChange, atDevicePixels, withDevicePixelRatio} from "./devicePixelSurface";
import {pixelCanvasDisplayOptionsFromQuery} from "./framebufferFit";
import type {PixelCanvasDisplayOptions} from "./framebufferFit";
import {GpuCanvasDisplay} from "./gpuCanvasDisplay";
import type {PixelSurfaceSize} from "./worldWorkerProtocol";

export class DevicePixelGpuCanvasDisplay extends GpuCanvasDisplay {
    public constructor(container: HTMLElement, options: PixelCanvasDisplayOptions = {}) {
        super(container, atDevicePixels(options));
    }

    public override surfaceSize(): PixelSurfaceSize {
        return withDevicePixelRatio(super.surfaceSize(), this.shell);
    }

    public override onResize(listener: () => void): () => void {
        return alsoOnRatioChange(this.shell, super.onResize(listener), listener);
    }
}

export function gpuCanvasDisplayAtDevicePixels(container: HTMLElement, search: string): DevicePixelGpuCanvasDisplay {
    return new DevicePixelGpuCanvasDisplay(container, pixelCanvasDisplayOptionsFromQuery(search));
}
